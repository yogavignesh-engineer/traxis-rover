/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * 🔐 TRAXIS CREDENTIALS — KEEP OUT OF VERSION CONTROL
 * ═══════════════════════════════════════════════════════════════════════════════
 * 
 * v46.0 Minor #1: Extracted from rover.ino to avoid exposing credentials
 * on projectors, GitHub pushes, or hackathon demos.
 * 
 * ⚠️ ADD THIS FILE TO .gitignore:
 *    firmware code/rover/credentials.h
 * 
 * To configure for your environment, copy credentials.h.example → credentials.h
 * and fill in your values.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

#ifndef TRAXIS_CREDENTIALS_H
#define TRAXIS_CREDENTIALS_H

// Primary WiFi network
const char* WIFI_SSID     = "Redmi Note 13 Pro 5G";
const char* WIFI_PASS     = "12345678";

// Optional: Secondary WiFi (leave empty to skip)
const char* WIFI_SSID2    = "";
const char* WIFI_PASS2    = "";

// Backend server
const char* SERVER_IP     = "10.36.220.197";
const uint16_t SERVER_PORT = 3001;

#endif // TRAXIS_CREDENTIALS_H
