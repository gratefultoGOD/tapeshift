# Requirements Document

## Introduction

Optional password protection for TapeShift recordings using standard, reviewed primitives only:
Argon2id (RFC 9106, via hash-wasm) for key derivation and AES-256-GCM (Web Crypto) for authenticated encryption.

## Requirements

### Requirement 1: Encrypt

**User Story:** As a user, I want to protect a recording with a password so that someone with the WAV cannot read my file.

#### Acceptance Criteria

1. WHERE password protection is enabled, THE Encoder SHALL derive a 256-bit key with Argon2id (64 MiB, 3 passes, parallelism 1) from the NFC-normalized password and a fresh random 16-byte salt.
2. THE Encoder SHALL encrypt the container body (including filename and MIME type) with AES-256-GCM using a fresh random 12-byte nonce and the container header as additional data.
3. THE App SHALL require at least 8 characters and a matching confirmation, and SHALL state that a lost password cannot be recovered.

### Requirement 2: Decrypt

**User Story:** As a user, I want only the right password to open the recording.

#### Acceptance Criteria

1. WHEN no password is given for an encrypted recording, THE Decoder SHALL report `needs-password` and return no file.
2. IF the password is wrong or any header or ciphertext byte was altered, THEN THE Decoder SHALL report `AUTH_FAILED` with a message that does not say which, and SHALL return no plaintext.
3. THE Decoder SHALL reject KDF parameters outside 8-64 MiB memory and 1-4 passes before running the KDF, and SHALL reject a body shorter than the GCM tag.
4. THE Codec SHALL never log or persist passwords, keys or plaintext.

### Requirement 3: Verification

1. THE Argon2id output SHALL match the independent `argon2-cffi` (libargon2) reference on committed vectors, including the default cost.
2. THE test suite SHALL cover wrong password, altered ciphertext, altered header (with a valid CRC), fresh salt/nonce, and an end-to-end audio round trip.
