package com.example.backend.auth;

import com.example.backend.common.ApiException;
import com.example.backend.config.OAuthProperties;
import java.security.KeyPair;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import static com.example.backend.auth.GoogleTestKeys.*;
import static org.junit.jupiter.api.Assertions.*;

class OAuthTokenVerifierTest {

    @Test
    void verifiesSignatureIssuerAudienceExpiryAndSubject() throws Exception {
        KeyPair trusted = generateKeyPair();
        OAuthTokenVerifier verifier = verifierFor(trusted, new OAuthProperties(" " + CLIENT_ID + " "));
        Instant future = Instant.now().plusSeconds(300);
        for (String issuer : new String[] {ISSUER, "accounts.google.com"}) {
            String valid = token(trusted, issuer, CLIENT_ID, future, "sub");
            assertEquals("sub", verifier.verify("GOOGLE", valid).getSubject());
            assertEquals("OAUTH_NOT_CONFIGURED",
                    assertThrows(ApiException.class, () -> verifier.verify("APPLE", valid)).getCode());
        }
        for (String invalid : new String[] {
                token(generateKeyPair(), ISSUER, CLIENT_ID, future, "sub"),
                token(trusted, "https://evil.example", CLIENT_ID, future, "sub"),
                token(trusted, ISSUER, "wrong-client", future, "sub"),
                token(trusted, ISSUER, CLIENT_ID, Instant.now().minusSeconds(1), "sub"),
                token(trusted, ISSUER, CLIENT_ID, null, "sub"),
                token(trusted, ISSUER, CLIENT_ID, future, "") }) {
            assertEquals("INVALID_ID_TOKEN",
                    assertThrows(ApiException.class, () -> verifier.verify("GOOGLE", invalid)).getCode());
        }
    }
}
