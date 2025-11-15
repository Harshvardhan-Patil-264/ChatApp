package com.chatapp.api.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "user_public_keys")
public class UserPublicKey {

    @Id
    @Column(name = "username", nullable = false, length = 100)
    private String username;

    @Column(name = "public_key_pem", nullable = false, columnDefinition = "TEXT")
    private String publicKeyPem;

    public UserPublicKey() {}

    public UserPublicKey(String username, String publicKeyPem) {
        this.username = username;
        this.publicKeyPem = publicKeyPem;
    }

    public String getUsername() {
        return username;
    }

    public void setUsername(String username) {
        this.username = username;
    }

    public String getPublicKeyPem() {
        return publicKeyPem;
    }

    public void setPublicKeyPem(String publicKeyPem) {
        this.publicKeyPem = publicKeyPem;
    }
}


