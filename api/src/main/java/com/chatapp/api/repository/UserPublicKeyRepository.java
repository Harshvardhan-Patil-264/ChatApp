package com.chatapp.api.repository;

import com.chatapp.api.model.UserPublicKey;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UserPublicKeyRepository extends JpaRepository<UserPublicKey, String> {
}


