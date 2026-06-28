import { Command } from 'commander';
import chalk from 'chalk';
import { ConfigManager } from '../../core/config';
import { DatabaseManager } from '../../core/database';
import { EncryptionEngine } from '../../core/encryption';
import { GitManager } from '../../core/git';
import fs from 'fs';
import path from 'path';

export const encryptCommand = new Command('encrypt')
  .description('Encrypt all plaintext .env files in the project')
  .option('-f, --file <file>', 'Specific .env file to encrypt')
  .option('--output-dir <dir>', 'Output directory for encrypted files')
  .action(async (options) => {
    try {
      const configManager = new ConfigManager();
      if (!configManager.configExists()) {
        console.error(chalk.red('No EnvMesh project found. Run "envmesh init" first.'));
        process.exit(1);
      }

      const masterKey = configManager.loadMasterKey();
      const engine = new EncryptionEngine(masterKey);
      const db = new DatabaseManager();
      await db.init();
      const config = configManager.loadConfig();
      const project = db.getProjectByName(config.projectName);
      if (!project) {
        console.error(chalk.red('Project not found.'));
        db.close();
        process.exit(1);
      }

      const encryptedDir = configManager.getEncryptedDir();
      let filesToEncrypt: string[] = [];

      if (options.file) {
        if (!fs.existsSync(options.file)) {
          console.error(chalk.red(`File not found: ${options.file}`));
          process.exit(1);
        }
        filesToEncrypt = [options.file];
      } else {
        const envFiles = fs.readdirSync(process.cwd()).filter(f =>
          f.startsWith('.env') && !f.includes('.encrypted') && f !== '.env.example'
        );
        if (envFiles.length === 0) {
          console.log(chalk.yellow('No .env files found to encrypt.'));
          db.close();
          return;
        }
        filesToEncrypt = envFiles;
      }

      let encryptedCount = 0;
      for (const file of filesToEncrypt) {
        const content = fs.readFileSync(file, 'utf8');
        const lines = content.split('\n').filter(l => l.trim() && !l.startsWith('#'));
        const envVars: Record<string, string> = {};

        for (const line of lines) {
          const eqIdx = line.indexOf('=');
          if (eqIdx > 0) {
            const k = line.substring(0, eqIdx).trim();
            const v = line.substring(eqIdx + 1).trim();
            if (k) envVars[k] = v;
          }
        }

        const envName = file.replace('.env', '').replace(/^\./, '') || 'development';
        const env = db.getEnvironmentByName(project.id, envName) ||
          db.createEnvironment(project.id, envName);

        for (const [key, value] of Object.entries(envVars)) {
          const encrypted = engine.encrypt(value);
          db.upsertSecret(
            env.id,
            key,
            Buffer.from(encrypted.ciphertext, 'hex'),
            Buffer.from(encrypted.iv, 'hex'),
            Buffer.from(encrypted.authTag, 'hex')
          );
          encryptedCount++;
        }

        const encryptedFilePath = path.join(encryptedDir, `${file}.encrypted`);
        const encryptedContent = Buffer.from(
          Object.entries(envVars).map(([k, v]) => {
            const e = engine.encrypt(v);
            return `${k}=${e.ciphertext}:${e.iv}:${e.authTag}`;
          }).join('\n')
        );
        fs.writeFileSync(encryptedFilePath, encryptedContent);

        console.log(chalk.green(`  Encrypted ${Object.keys(envVars).length} variables from ${file}`));
      }

      db.addAuditLog(null, 'encrypt', 'project', project.id, JSON.stringify({ files: filesToEncrypt, count: encryptedCount }));

      const git = new GitManager();
      if (config.autoCommit) {
        await git.commit('chore(envmesh): encrypt .env files');
      }

      db.close();
      console.log(chalk.bold.green(`\n✓ Encrypted ${encryptedCount} variables from ${filesToEncrypt.length} file(s).`));
    } catch (err: any) {
      console.error(chalk.red(`Error: ${err.message}`));
      process.exit(1);
    }
  });
