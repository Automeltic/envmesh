import { Command } from 'commander';
import chalk from 'chalk';
import { ConfigManager } from '../../core/config';
import { DatabaseManager } from '../../core/database';
import { EncryptionEngine } from '../../core/encryption';

export const listCommand = new Command('list')
  .description('List all secrets in an environment')
  .argument('[environment]', 'Environment name', 'development')
  .option('--show-values', 'Show decrypted values (use with caution)')
  .option('--json', 'Output as JSON')
  .action(async (environment, options) => {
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

      const env = db.getEnvironmentByName(project.id, environment);
      if (!env) {
        console.error(chalk.red(`Environment "${environment}" not found.`));
        db.close();
        process.exit(1);
      }

      const secrets: any[] = db.getSecrets(env.id);
      if (options.json) {
        const output = secrets.map((s: any) => {
          const entry: any = {
            key: s.key,
            version: s.version,
            createdAt: s.createdAt,
            updatedAt: s.updatedAt,
          };
          if (options.showValues) {
            entry.value = engine.decrypt({
              ciphertext: s.encryptedValue.toString('hex'),
              iv: s.iv.toString('hex'),
              authTag: s.authTag.toString('hex'),
            });
          }
          return entry;
        });
        console.log(JSON.stringify(output, null, 2));
      } else {
        console.log(chalk.bold(`\nSecrets in "${environment}" (${secrets.length} total):\n`));
        for (const secret of secrets) {
          const value = options.showValues
            ? engine.decrypt({
                ciphertext: secret.encryptedValue.toString('hex'),
                iv: secret.iv.toString('hex'),
                authTag: secret.authTag.toString('hex'),
              })
            : '********';
          console.log(`  ${chalk.cyan(secret.key)} = ${value}  ${chalk.grey(`(v${secret.version})`)}`);
        }
        console.log();
      }

      db.close();
    } catch (err: any) {
      console.error(chalk.red(`Error: ${err.message}`));
      process.exit(1);
    }
  });
