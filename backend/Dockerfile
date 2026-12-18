# build
FROM eclipse-temurin:25-jdk AS build
WORKDIR /app
COPY gradlew .
COPY gradle/ gradle/
COPY build.gradle.kts settings.gradle.kts ./
COPY src/ src/
RUN chmod +x gradlew && sed -i 's/\r$//' gradlew && ./gradlew bootJar --no-daemon

# Download only at build time. Pin both files to the revision used by build_gift_index.py.
FROM python:3.12-slim-bookworm AS encoder
WORKDIR /e5
RUN pip install --no-cache-dir --only-binary=:all: --target=/e5/lib \
    onnxruntime==1.25.0 tokenizers==0.22.2 numpy==2.4.4
RUN python -c "import urllib.request as u; base='https://huggingface.co/Xenova/multilingual-e5-small/resolve/761b726dd34fb83930e26aab4e9ac3899aa1fa78/'; u.urlretrieve(base+'tokenizer.json','tokenizer.json'); u.urlretrieve(base+'onnx/model_quantized.onnx','model_quantized.onnx')" \
    && echo "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39  tokenizer.json" | sha256sum -c - \
    && echo "f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193  model_quantized.onnx" | sha256sum -c -
COPY tools/encode_product.py ./

# runtime
FROM eclipse-temurin:25-jre-noble AS jre
FROM python:3.12-slim-bookworm
WORKDIR /app
COPY --from=jre /opt/java/openjdk /opt/java/openjdk
ENV JAVA_HOME=/opt/java/openjdk PATH="/opt/java/openjdk/bin:${PATH}"
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl libgomp1 \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd -r app && useradd -r -g app app
COPY --from=encoder /e5 /opt/e5
ENV GIFT_E5_HOME=/opt/e5
USER app
RUN java -version && echo '["kiểm tra sản phẩm"]' | PYTHONPATH=/opt/e5/lib python3 /opt/e5/encode_product.py > /tmp/vector.bin \
    && test "$(wc -c < /tmp/vector.bin)" -eq 384 && rm /tmp/vector.bin
COPY --from=build --chown=app:app /app/build/libs/*.jar app.jar
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
