package com.chatapp.api.controller;

import com.chatapp.api.repository.UserPublicKeyRepository;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/users")
public class UserController {

    private final UserPublicKeyRepository userPublicKeyRepository;

    public UserController(UserPublicKeyRepository userPublicKeyRepository) {
        this.userPublicKeyRepository = userPublicKeyRepository;
    }

    @GetMapping
    public ResponseEntity<List<Map<String, String>>> getAllUsers() {
        List<Map<String, String>> users = userPublicKeyRepository.findAll()
            .stream()
            .map(key -> Map.of("username", key.getUsername()))
            .collect(Collectors.toList());
        return ResponseEntity.ok(users);
    }
}

