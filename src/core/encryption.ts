import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH = 32;
const IV_LENGTH = 16;
const TAG_LENGTH = 16;
const SALT_LENGTH = 32;
const ITERATIONS = 100000;
const DIGEST = 'sha512';

export interface EncryptedData {
  ciphertext: string;
  iv: string;
  authTag: string;
}

export class EncryptionEngine {
  private masterKey: Buffer;

  constructor(masterKey: Buffer) {
    if (masterKey.length !== KEY_LENGTH) {
      throw new Error(`Master key must be ${KEY_LENGTH} bytes`);
    }
    this.masterKey = masterKey;
  }

  static generateMasterKey(): Buffer {
    return crypto.randomBytes(KEY_LENGTH);
  }

  static deriveKeyFromPassphrase(passphrase: string, salt?: Buffer): { key: Buffer; salt: Buffer } {
    const derivedSalt = salt || crypto.randomBytes(SALT_LENGTH);
    const key = crypto.pbkdf2Sync(passphrase, derivedSalt, ITERATIONS, KEY_LENGTH, DIGEST);
    return { key, salt: derivedSalt };
  }

  encrypt(plaintext: string): EncryptedData {
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(ALGORITHM, this.masterKey, iv);
    let ciphertext = cipher.update(plaintext, 'utf8', 'hex');
    ciphertext += cipher.final('hex');
    const authTag = cipher.getAuthTag().toString('hex');
    return { ciphertext, iv: iv.toString('hex'), authTag };
  }

  decrypt(data: EncryptedData): string {
    const decipher = crypto.createDecipheriv(
      ALGORITHM,
      this.masterKey,
      Buffer.from(data.iv, 'hex')
    );
    decipher.setAuthTag(Buffer.from(data.authTag, 'hex'));
    let plaintext = decipher.update(data.ciphertext, 'hex', 'utf8');
    plaintext += decipher.final('utf8');
    return plaintext;
  }

  static encryptWithPassphrase(plaintext: string, passphrase: string): { encrypted: EncryptedData; salt: string } {
    const { key, salt } = EncryptionEngine.deriveKeyFromPassphrase(passphrase);
    const engine = new EncryptionEngine(key);
    const encrypted = engine.encrypt(plaintext);
    return { encrypted, salt: salt.toString('hex') };
  }

  static decryptWithPassphrase(data: EncryptedData, passphrase: string, saltHex: string): string {
    const salt = Buffer.from(saltHex, 'hex');
    const { key } = EncryptionEngine.deriveKeyFromPassphrase(passphrase, salt);
    const engine = new EncryptionEngine(key);
    return engine.decrypt(data);
  }

  static generateKeyFromPassphrase(passphrase: string): { key: Buffer; salt: string } {
    const salt = crypto.randomBytes(SALT_LENGTH);
    const key = crypto.pbkdf2Sync(passphrase, salt, ITERATIONS, KEY_LENGTH, DIGEST);
    return { key, salt: salt.toString('hex') };
  }
}
