package com.example.backend.auth.dto;

/** Public Google Web client ID only. Never serialize the server configuration. */
public record GoogleSignInConfig(String webClientId) { }
