package com.chatapp.api.controller;

import com.chatapp.api.model.UserPublicKey;
import com.chatapp.api.repository.UserPublicKeyRepository;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/keys")
public class PublicKeyController {

    private final UserPublicKeyRepository repository;

    public PublicKeyController(UserPublicKeyRepository repository) {
        this.repository = repository;
    }

    @PostMapping("/{username}")
    public ResponseEntity<Void> registerPublicKey(@PathVariable String username, @RequestBody String publicKeyPem) {
        if (publicKeyPem == null || publicKeyPem.isBlank()) {
            return ResponseEntity.badRequest().build();
        }
        repository.save(new UserPublicKey(username, publicKeyPem.trim()));
        return ResponseEntity.status(HttpStatus.CREATED).build();
    }

    @GetMapping("/{username}")
    public ResponseEntity<Map<String, String>> getPublicKey(@PathVariable String username) {
        Optional<UserPublicKey> found = repository.findById(username);
        if (found.isEmpty()) {
            return ResponseEntity.notFound().build();
        }
        return ResponseEntity.ok(Map.of("username", username, "publicKeyPem", found.get().getPublicKeyPem()));
    }
}


