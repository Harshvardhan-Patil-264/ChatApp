package com.chatapp.api.controller;

import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@RestController
@RequestMapping("/api/images")
public class ImageController {

    private static final String UPLOAD_DIR = "uploads/images";
    private static final Map<String, String> imageContentTypes = new ConcurrentHashMap<>();

    static {
        // Create upload directory if it doesn't exist
        try {
            Path uploadPath = Paths.get(UPLOAD_DIR);
            if (!Files.exists(uploadPath)) {
                Files.createDirectories(uploadPath);
            }
        } catch (IOException e) {
            System.err.println("Failed to create upload directory: " + e.getMessage());
        }
    }

    @PostMapping(value = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<?> uploadImage(@RequestParam("file") MultipartFile file) {
        try {
            // Validate file
            if (file.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("error", "File is empty"));
            }

            // Validate image type
            String contentType = file.getContentType();
            if (contentType == null || !contentType.startsWith("image/")) {
                return ResponseEntity.badRequest().body(Map.of("error", "File must be an image"));
            }

            // Check file size (max 10MB)
            long maxSize = 10 * 1024 * 1024; // 10MB
            if (file.getSize() > maxSize) {
                double fileSizeMB = file.getSize() / (1024.0 * 1024.0);
                return ResponseEntity.badRequest().body(Map.of(
                    "error", String.format("File size (%.2fMB) exceeds 10MB limit. Please select a smaller image.", fileSizeMB)
                ));
            }

            // Generate unique image ID
            String imageId = UUID.randomUUID().toString();
            
            // Determine file extension from content type
            String extension = getExtensionFromContentType(contentType);
            String filename = imageId + extension;
            
            // Save file to disk
            Path filePath = Paths.get(UPLOAD_DIR, filename);
            Files.write(filePath, file.getBytes());
            
            // Store content type for retrieval
            imageContentTypes.put(imageId, contentType);

            // Return short URL
            String imageUrl = "/api/images/" + imageId;
            
            System.out.println("✅ Image uploaded: " + imageId + " (" + file.getSize() + " bytes)");

            return ResponseEntity.ok(Map.of(
                "imageId", imageId,
                "imageUrl", imageUrl,
                "contentType", contentType,
                "size", file.getSize(),
                "message", "Image uploaded successfully"
            ));

        } catch (Exception e) {
            System.err.println("Error uploading image: " + e.getMessage());
            e.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(Map.of("error", "Failed to upload image: " + e.getMessage()));
        }
    }

    @GetMapping("/{imageId}")
    public ResponseEntity<?> getImage(@PathVariable String imageId) {
        try {
            // Get content type
            String contentType = imageContentTypes.get(imageId);
            if (contentType == null) {
                // Try to detect from file
                contentType = "image/png"; // default
            }

            // Find file (try different extensions)
            String[] extensions = {".png", ".jpg", ".jpeg", ".gif", ".webp"};
            File imageFile = null;
            
            for (String ext : extensions) {
                Path filePath = Paths.get(UPLOAD_DIR, imageId + ext);
                File file = filePath.toFile();
                if (file.exists()) {
                    imageFile = file;
                    break;
                }
            }

            if (imageFile == null || !imageFile.exists()) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("error", "Image not found"));
            }

            Resource resource = new FileSystemResource(imageFile);
            
            return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(contentType))
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"" + imageFile.getName() + "\"")
                .body(resource);

        } catch (Exception e) {
            System.err.println("Error retrieving image: " + e.getMessage());
            e.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(Map.of("error", "Failed to retrieve image: " + e.getMessage()));
        }
    }

    private String getExtensionFromContentType(String contentType) {
        if (contentType == null) return ".png";
        return switch (contentType.toLowerCase()) {
            case "image/jpeg" -> ".jpg";
            case "image/png" -> ".png";
            case "image/gif" -> ".gif";
            case "image/webp" -> ".webp";
            default -> ".png";
        };
    }
}

