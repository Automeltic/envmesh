import { EncryptionEngine, EncryptedData } from '../../src/core/encryption';

describe('EncryptionEngine', () => {
  const masterKey = EncryptionEngine.generateMasterKey();
  const engine = new EncryptionEngine(masterKey);

  describe('encrypt and decrypt', () => {
    it('should encrypt and decrypt a string correctly', () => {
      const plaintext = 'Hello, EnvMesh!';
      const encrypted = engine.encrypt(plaintext);
      expect(encrypted.ciphertext).toBeDefined();
      expect(encrypted.iv).toBeDefined();
      expect(encrypted.authTag).toBeDefined();

      const decrypted = engine.decrypt(encrypted);
      expect(decrypted).toBe(plaintext);
    });

    it('should produce different ciphertexts for same plaintext (different IV)', () => {
      const plaintext = 'same value';
      const e1 = engine.encrypt(plaintext);
      const e2 = engine.encrypt(plaintext);
      expect(e1.ciphertext).not.toBe(e2.ciphertext);
      expect(e1.iv).not.toBe(e2.iv);
    });

    it('should handle empty string', () => {
      const encrypted = engine.encrypt('');
      expect(engine.decrypt(encrypted)).toBe('');
    });

    it('should handle special characters', () => {
      const special = '!@#$%^&*()_+-=[]{}|;:\'",.<>?/~`\n\t\\';
      const encrypted = engine.encrypt(special);
      expect(engine.decrypt(encrypted)).toBe(special);
    });

    it('should handle long strings', () => {
      const long = 'A'.repeat(10000);
      const encrypted = engine.encrypt(long);
      expect(engine.decrypt(encrypted)).toBe(long);
    });
  });

  describe('generateMasterKey', () => {
    it('should generate a 32-byte key', () => {
      const key = EncryptionEngine.generateMasterKey();
      expect(key.length).toBe(32);
    });

    it('should generate unique keys', () => {
      const key1 = EncryptionEngine.generateMasterKey();
      const key2 = EncryptionEngine.generateMasterKey();
      expect(key1.toString('hex')).not.toBe(key2.toString('hex'));
    });
  });

  describe('deriveKeyFromPassphrase', () => {
    it('should derive a key from passphrase', () => {
      const { key, salt } = EncryptionEngine.deriveKeyFromPassphrase('my-secret-passphrase');
      expect(key.length).toBe(32);
      expect(salt.length).toBe(32);
    });

    it('should derive the same key with same passphrase and salt', () => {
      const passphrase = 'test-passphrase';
      const { key: k1, salt } = EncryptionEngine.deriveKeyFromPassphrase(passphrase);
      const { key: k2 } = EncryptionEngine.deriveKeyFromPassphrase(passphrase, salt);
      expect(k1.toString('hex')).toBe(k2.toString('hex'));
    });

    it('should derive different keys with different salts', () => {
      const passphrase = 'test-passphrase';
      const { key: k1 } = EncryptionEngine.deriveKeyFromPassphrase(passphrase);
      const { key: k2 } = EncryptionEngine.deriveKeyFromPassphrase(passphrase);
      expect(k1.toString('hex')).not.toBe(k2.toString('hex'));
    });
  });

  describe('passphrase encryption/decryption', () => {
    it('should encrypt and decrypt with passphrase', () => {
      const plaintext = 'secret-value-123';
      const { encrypted, salt } = EncryptionEngine.encryptWithPassphrase(plaintext, 'my-passphrase');
      const decrypted = EncryptionEngine.decryptWithPassphrase(encrypted, 'my-passphrase', salt);
      expect(decrypted).toBe(plaintext);
    });

    it('should fail with wrong passphrase', () => {
      const plaintext = 'secret-value';
      const { encrypted, salt } = EncryptionEngine.encryptWithPassphrase(plaintext, 'correct-passphrase');
      expect(() => {
        EncryptionEngine.decryptWithPassphrase(encrypted, 'wrong-passphrase', salt);
      }).toThrow();
    });
  });

  describe('constructor validation', () => {
    it('should throw for invalid key length', () => {
      expect(() => new EncryptionEngine(Buffer.alloc(16))).toThrow();
      expect(() => new EncryptionEngine(Buffer.alloc(10))).toThrow();
    });

    it('should accept valid key', () => {
      expect(() => new EncryptionEngine(Buffer.alloc(32))).not.toThrow();
    });
  });
});
