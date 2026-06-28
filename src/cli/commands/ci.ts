import { Command } from 'commander';
import chalk from 'chalk';
import { ConfigManager } from '../../core/config';
import { DatabaseManager } from '../../core/database';
import { EncryptionEngine } from '../../core/encryption';
import { getAdapter } from '../../adapters';
import fs from 'fs';
import path from 'path';

export const ciCommand = new Command('ci')
  .description('Non-interactive CI/CD mode: pull secrets, generate .env, run tests')
  .option('-e, --environment <name>', 'Environment to use', 'development')
  .option('-o, --output <file>', 'Output .env file path', '.env')
  .option('--store-type <type>', 'Store type to pull from')
  .option('--run <command>', 'Command to run after generating .env')
  .option('--no-cleanup', 'Do not remove .env file after command completes')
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

      const env = db.getEnvironmentByName(project.id, options.environment);
      if (!env) {
        console.error(chalk.red(`Environment "${options.environment}" not found.`));
        db.close();
        process.exit(1);
      }

      const secrets = db.getSecrets(env.id);
      if (secrets.length === 0) {
        console.log(chalk.yellow(`No secrets in "${options.environment}". Attempting to pull from store...`));
        const storeConfig = db.getDefaultStoreConfig(project.id);
        if (storeConfig) {
          const adapter = getAdapter(storeConfig.storeType);
          const result = await adapter.pull([], JSON.parse(storeConfig.config));
          if (result.secrets.length > 0) {
            for (const s of result.secrets) {
              const encrypted = engine.encrypt(s.value);
              db.upsertSecret(
                env.id, s.key,
                Buffer.from(encrypted.ciphertext, 'hex'),
                Buffer.from(encrypted.iv, 'hex'),
                Buffer.from(encrypted.authTag, 'hex')
              );
            }
            console.log(chalk.green(`Pulled ${result.secrets.length} secrets from store.`));
          }
        }
      }

      const allSecrets = db.getSecrets(env.id);
      if (allSecrets.length === 0) {
        console.error(chalk.red('No secrets available. Cannot generate .env file.'));
        db.close();
        process.exit(1);
      }

      const outputPath = path.resolve(options.output);
      const lines: string[] = [];
      for (const secret of allSecrets) {
        const decrypted = engine.decrypt({
          ciphertext: secret.encryptedValue.toString('hex'),
          iv: secret.iv.toString('hex'),
          authTag: secret.authTag.toString('hex'),
        });
        lines.push(`${secret.key}=${decrypted}`);
      }
      fs.writeFileSync(outputPath, lines.join('\n') + '\n');
      console.log(chalk.green(`✓ Generated ${outputPath} with ${allSecrets.length} variables.`));

      if (options.run) {
        console.log(chalk.cyan(`\nRunning: ${options.run}`));
        const { execSync } = require('child_process');
        try {
          execSync(options.run, {
            stdio: 'inherit',
            env: { ...process.env, ...Object.fromEntries(lines.map(l => {
              const [k, ...v] = l.split('=');
              return [k, v.join('=')];
            })) },
          });
        } catch (err: any) {
          console.error(chalk.red(`Command failed with exit code ${err.status}`));
          if (!options.cleanup) {
            fs.unlinkSync(outputPath);
          }
          db.close();
          process.exit(err.status || 1);
        }
      }

      if (!options.cleanup) {
        fs.unlinkSync(outputPath);
        console.log(chalk.grey(`Cleaned up ${outputPath}`));
      }

      db.addAuditLog(null, 'ci', 'environment', env.id,
        JSON.stringify({ environment: options.environment, outputFile: options.output, command: options.run }));

      db.close();
      console.log(chalk.bold.green('\n✓ CI mode completed successfully.'));
    } catch (err: any) {
      console.error(chalk.red(`Error: ${err.message}`));
      process.exit(1);
    }
  });
