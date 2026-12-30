package com.example.backend.ai;

import com.example.backend.catalog.DemoCatalog;
import com.example.backend.catalog.ProductCatalogDtos.AdminProduct;
import com.example.backend.catalog.ProductCatalogService;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.annotation.Profile;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

/** PostgreSQL holds one current E5 vector or a durable job, never a user's search text. */
@Component
@Profile("mobile-cloud")
public class CatalogEmbeddings {
    private static final Logger LOG = LoggerFactory.getLogger(CatalogEmbeddings.class);
    private static final String UPSERT = """
            INSERT INTO catalog_embeddings AS e(product_id, version, passage, embedding)
            VALUES (?, ?, ?, ?)
            ON CONFLICT (product_id) DO UPDATE SET
                version=excluded.version, passage=excluded.passage, failures=0, due_at=now(),
                embedding=CASE WHEN excluded.passage=e.passage THEN e.embedding ELSE excluded.embedding END
            WHERE e.version < excluded.version
            """;
    private final JdbcTemplate jdbc;
    private final ProductCatalogService catalog;
    private final GiftAiProperties settings;
    private final ProductEncoder encoder;
    private final java.util.concurrent.ScheduledExecutorService executor =
            Executors.newSingleThreadScheduledExecutor(Thread.ofPlatform().daemon().name("gift-e5").factory());
    private ScheduledFuture<?> next;

    CatalogEmbeddings(JdbcTemplate jdbc, ProductCatalogService catalog, GiftAiProperties settings,
                      ProductEncoder encoder) {
        this.jdbc = jdbc;
        this.catalog = catalog;
        this.settings = settings;
        this.encoder = encoder;
    }

    private Object[] input(AdminProduct p) {
        var tags = new TreeSet<String>();
        if (p.category() != null) tags.add(GiftCriteria.normalize(p.category()));
        if (p.tags() != null) p.tags().forEach(t -> tags.add(GiftCriteria.normalize(t)));
        String title = GiftCriteria.normalize(p.title());
        byte[] bundled = null;
        if (settings.demoCatalog() && DemoCatalog.profile(p) != null) {
            bundled = GiftVectorIndex.packed(title, tags);
        }
        String passage = null;
        if (bundled == null) {
            String description = p.description() == null ? "" : GiftCriteria.normalize(p.description());
            passage = title + " — " + String.join(", ", tags) + ". " + description;
            // Bound memory before the tokenizer enforces the 512-token model limit.
            passage = passage.substring(0, Math.min(6000, passage.length()));
        }
        return new Object[]{Long.parseLong(p.productId()), p.version(), passage, bundled};
    }

    @EventListener(ApplicationReadyEvent.class)
    public void restore() {
        var current = new HashMap<String, Long>();
        jdbc.query("SELECT product_id,version FROM catalog_embeddings", rs -> {
            current.put(rs.getString(1), rs.getLong(2));
        });
        var missing = catalog.findCandidates(0, Long.MAX_VALUE, Integer.MAX_VALUE).items().stream()
                .filter(p -> current.getOrDefault(p.productId(), 0L) < p.version()).map(this::input).toList();
        if (!missing.isEmpty()) jdbc.batchUpdate(UPSERT, missing);
        LOG.info("E5 catalog synchronized, {} products indexed or queued", missing.size());
        schedule(0);
    }

    // Runs inside the same transaction as Admin's version insert. Rollback also cancels the job.
    @EventListener
    public void changed(AdminProduct product) {
        if (product.active()) jdbc.update(UPSERT, input(product));
        else jdbc.update("DELETE FROM catalog_embeddings WHERE product_id=?", Long.parseLong(product.productId()));
    }

    @TransactionalEventListener
    public void committed(AdminProduct product) {
        if (product.active()) schedule(0);
    }

    private synchronized void schedule(long seconds) {
        if (!encoder.enabled() || executor.isShutdown()) return;
        if (next != null && !next.isDone() && next.getDelay(TimeUnit.MILLISECONDS) <= seconds * 1000) return;
        if (next != null) next.cancel(false);
        next = executor.schedule(this::drain, seconds, TimeUnit.SECONDS);
    }

    private void drain() {
        synchronized (this) { next = null; }
        try {
            if (processBatch()) {
                schedule(0);
                return;
            }
            Long wait = jdbc.queryForObject("""
                    SELECT ceil(extract(epoch FROM min(due_at) - now()))::bigint
                    FROM catalog_embeddings WHERE embedding IS NULL
                    """, Long.class);
            if (wait != null) schedule(Math.max(1, wait));
        } catch (RuntimeException error) {
            LOG.warn("E5 queue unavailable, retrying in 30 seconds ({})", error.getClass().getSimpleName());
            schedule(30);
        }
    }

    private record Job(long id, long version, String passage) {}

    boolean processBatch() {
        // Short database lease only. Inference never holds an open database transaction.
        var jobs = jdbc.query("""
                UPDATE catalog_embeddings e SET due_at=now()+interval '2 minutes'
                WHERE product_id IN (SELECT product_id FROM catalog_embeddings
                    WHERE embedding IS NULL AND due_at<=now() ORDER BY due_at, product_id
                    LIMIT 8 FOR UPDATE SKIP LOCKED)
                RETURNING product_id,version,passage
                """, (rs, n) -> new Job(rs.getLong(1), rs.getLong(2), rs.getString(3)));
        if (jobs.isEmpty()) return false;
        try {
            byte[] bytes = encoder.encode(jobs.stream().map(Job::passage).toList());
            if (bytes.length != jobs.size() * 384) throw new IllegalStateException("Invalid E5 batch size");
            List<Object[]> updates = new ArrayList<>();
            for (int i = 0; i < jobs.size(); i++) {
                Job job = jobs.get(i);
                byte[] vector = Arrays.copyOfRange(bytes, i * 384, (i + 1) * 384);
                if (Arrays.equals(vector, new byte[384])) throw new IllegalStateException("Empty E5 vector");
                updates.add(new Object[]{vector, job.id(), job.version()});
            }
            jdbc.batchUpdate("""
                    UPDATE catalog_embeddings SET embedding=?, failures=0
                    WHERE product_id=? AND version=? AND embedding IS NULL
                    """, updates);
            LOG.info("E5 processed {} products", jobs.size());
        } catch (Exception error) {
            if (error instanceof InterruptedException) Thread.currentThread().interrupt();
            for (Job job : jobs) {
                jdbc.update("""
                        UPDATE catalog_embeddings SET failures=failures+1,
                            due_at=now()+make_interval(secs=>least(900,15*power(2,least(failures,6))))
                        WHERE product_id=? AND version=? AND embedding IS NULL
                        """, job.id(), job.version());
            }
            LOG.warn("Retrying {} E5 products after {}", jobs.size(), error.getClass().getSimpleName());
        }
        return true;
    }

    Map<String, float[]> vectors() {
        var result = new HashMap<String, float[]>();
        jdbc.query("""
                SELECT product_id,version,embedding FROM catalog_embeddings
                WHERE passage IS NOT NULL AND embedding IS NOT NULL
                """, rs -> {
            byte[] bytes = rs.getBytes(3);
            var vector = GiftVectorIndex.empty();
            for (int i = 0; i < bytes.length; i++) vector[i] = bytes[i];
            result.put(rs.getString(1) + ":" + rs.getLong(2), GiftVectorIndex.unit(vector));
        });
        return result;
    }

    @PreDestroy
    public synchronized void close() {
        executor.shutdownNow();
    }
}
