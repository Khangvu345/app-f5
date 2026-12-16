package com.example.backend.ai;

import org.springframework.core.io.ClassPathResource;

import java.io.BufferedInputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Compact E5 index. Product keys change when an admin edits the indexed content. */
final class GiftVectorIndex {
    private static final int DIM = 384;
    private static final Map<String, byte[]> PACKED = new HashMap<>();
    private static final Map<String, float[]> VECTORS = read();

    private static Map<String, float[]> read() {
        var vectors = new HashMap<String, float[]>();
        var file = new ClassPathResource("rag/e5.idx");
        try (var in = new DataInputStream(new BufferedInputStream(file.getInputStream()))) {
            int high;
            while ((high = in.read()) != -1) {
                int length = high * 256 + in.readUnsignedByte();
                String key = new String(in.readNBytes(length), StandardCharsets.UTF_8);
                var vector = new float[DIM];
                byte[] packed = new byte[DIM];
                in.readFully(packed);
                if (key.startsWith("p:")) PACKED.put(key, packed);
                for (int i = 0; i < DIM; i++) vector[i] = packed[i];
                vectors.put(key, unit(vector));
            }
        } catch (IOException error) {
            throw new UncheckedIOException(error);
        }
        return Map.copyOf(vectors);
    }

    // Compose cached phrase vectors locally. Free text never enters a shared cache.
    static float[] phrase(String text) {
        var exact = VECTORS.get("q:" + text);
        if (exact != null) return exact;
        var words = List.of(text.split(" "));
        float[] sum = new float[DIM];
        for (int i = 0; i < words.size(); i++) {
            for (int end = Math.min(i + 4, words.size()); end > i; end--) {
                var part = VECTORS.get("q:" + String.join(" ", words.subList(i, end)));
                if (part == null) continue;
                add(sum, part, 1);
                i = end - 1;
                break;
            }
        }
        return unit(sum);
    }

    static float[] product(String title, Set<String> tags) {
        return VECTORS.get("p:" + title + "|" + String.join("|", tags));
    }

    static byte[] packed(String title, Set<String> tags) {
        return PACKED.get("p:" + title + "|" + String.join("|", tags));
    }

    static float[] empty() {
        return new float[DIM];
    }

    static void add(float[] sum, float[] value, float weight) {
        for (int i = 0; i < DIM; i++) sum[i] += value[i] * weight;
    }

    static double dot(float[] a, float[] b) {
        double total = 0;
        for (int i = 0; i < DIM; i++) total += a[i] * b[i];
        return total;
    }

    static float[] unit(float[] vector) {
        double norm = Math.sqrt(dot(vector, vector));
        if (norm > 0) for (int i = 0; i < DIM; i++) vector[i] /= norm;
        return vector;
    }
}
