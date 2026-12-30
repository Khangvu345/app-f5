package com.example.backend.ai;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.TimeUnit;

@Component
@Profile("mobile-cloud")
class ProductEncoder {
    private final String home;

    ProductEncoder(@Value("${GIFT_E5_HOME:}") String home) {
        this.home = home;
    }

    boolean enabled() {
        return !home.isBlank();
    }

    byte[] encode(List<String> passages) throws IOException, InterruptedException {
        var builder = new ProcessBuilder("python3", Path.of(home, "encode_product.py").toString());
        // The offline model only needs its own libraries, never app secrets.
        builder.environment().clear();
        builder.environment().put("PATH", "/usr/local/bin:/usr/bin:/bin");
        builder.environment().put("PYTHONPATH", Path.of(home, "lib").toString());
        builder.environment().put("OPENBLAS_NUM_THREADS", "1");
        builder.environment().put("TOKENIZERS_PARALLELISM", "false");
        builder.redirectError(ProcessBuilder.Redirect.DISCARD);
        var process = builder.start();
        var timeout = java.util.concurrent.CompletableFuture.delayedExecutor(90, TimeUnit.SECONDS);
        timeout.execute(() -> { if (process.isAlive()) process.destroyForcibly(); });
        try {
            try (var input = process.getOutputStream()) {
                input.write(JsonMapper.builder().build().writeValueAsBytes(passages));
            }
            // At most eight 384-byte vectors, smaller than the stdout pipe buffer.
            if (!process.waitFor(90, TimeUnit.SECONDS) || process.exitValue() != 0) {
                throw new IOException("E5 inference failed");
            }
            try (var output = process.getInputStream()) {
                return output.readNBytes(8 * 384 + 1);
            }
        } finally {
            if (process.isAlive()) process.destroyForcibly();
        }
    }
}
