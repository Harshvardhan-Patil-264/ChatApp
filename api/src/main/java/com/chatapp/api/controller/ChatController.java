package com.chatapp.api.controller;

import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.messaging.handler.annotation.SendTo;
import org.springframework.stereotype.Controller;

import java.util.UUID;

record ChatMessage(
        String sender,
        String content,
        String cipher,
        Boolean highSecurity,
        String codeWord,
        String image,
        Boolean isImageStego,
        Boolean isSimpleImage,
        String receiver,
        String type,
        Boolean hasImage,
        String messageId,
        String payload
) {}

@Controller
public class ChatController {

    @MessageMapping("/chat")
    @SendTo("/topic/messages")
    public ChatMessage broadcast(@Payload ChatMessage message) {
        String incomingType = message.type();
        String incomingContent = message.content();
        String incomingImage = message.image();
        Boolean incomingHasImage = message.hasImage();
        String payload = message.payload();
        String messageId = message.messageId() != null ? message.messageId() : UUID.randomUUID().toString();

        boolean contentLooksLikeImage = incomingContent != null && 
            (incomingContent.startsWith("data:image") || incomingContent.startsWith("/api/images/"));
        boolean imageLooksLikeImage = incomingImage != null && 
            (incomingImage.startsWith("data:image") || incomingImage.startsWith("/api/images/"));
        boolean hasImagePayload = Boolean.TRUE.equals(incomingHasImage) || contentLooksLikeImage || imageLooksLikeImage;

        String resolvedContent = incomingContent;
        String resolvedImage = incomingImage;

        if (resolvedImage == null && contentLooksLikeImage) {
            resolvedImage = incomingContent;
        }
        if (resolvedContent == null && imageLooksLikeImage) {
            resolvedContent = incomingImage;
        }

        String type = incomingType != null
                ? incomingType
                : hasImagePayload
                    ? (Boolean.TRUE.equals(message.isImageStego()) ? "image-stego" : "image")
                    : (message.cipher() != null ? "encrypted" : "text");

        ChatMessage normalized = new ChatMessage(
                message.sender(),
                resolvedContent,
                message.cipher(),
                message.highSecurity(),
                message.codeWord(),
                resolvedImage,
                message.isImageStego(),
                message.isSimpleImage(),
                message.receiver(),
                type,
                hasImagePayload,
                messageId,
                payload
        );

        System.out.println("📨 [BACKEND] Received message from: " + normalized.sender());
        System.out.println("   - Receiver: " + (normalized.receiver() != null ? normalized.receiver() : "null (broadcast)"));
        System.out.println("   - Type: " + normalized.type());
        System.out.println("   - hasImage flag: " + normalized.hasImage());
        System.out.println("   - Content prefix: " + (normalized.content() != null ? normalized.content().substring(0, Math.min(20, normalized.content().length())) : "null"));
        System.out.println("   - Image present: " + (normalized.image() != null));
        System.out.println("   - Is image stego: " + normalized.isImageStego());
        System.out.println("   - Has cipher: " + (normalized.cipher() != null && !normalized.cipher().isEmpty()));
        System.out.println("   - Message ID: " + normalized.messageId());
        System.out.println("   - Payload present: " + (normalized.payload() != null));
        System.out.println("   - Broadcasting to /topic/messages (all subscribers will receive)");

        return normalized;
    }
}


