import { Command } from 'commander';
import inquirer from 'inquirer';
import chalk from 'chalk';
import { ConfigManager } from '../../core/config';
import { DatabaseManager } from '../../core/database';
import { EncryptionEngine } from '../../core/encryption';
import fs from 'fs';
import path from 'path';

export const decryptCommand = new Command('decrypt')
  .description('Decrypt secrets to a local .env file for development')
  .option('-e, --environment <name>', 'Environment to decrypt', 'development')
  .option('-o, --output <file>', 'Output file path', '.env')
  .option('--stdout', 'Print to stdout instead of writing to file')
  .option('--overwrite', 'Overwrite existing output file without prompting')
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
        console.log(chalk.yellow(`No secrets found in "${options.environment}" environment.`));
        db.close();
        return;
      }

      const output: string[] = [];
      for (const secret of secrets) {
        const encrypted = {
          ciphertext: secret.encryptedValue.toString('hex'),
          iv: secret.iv.toString('hex'),
          authTag: secret.authTag.toString('hex'),
        };
        const decrypted = engine.decrypt(encrypted);
        output.push(`${secret.key}=${decrypted}`);
      }

      const content = output.join('\n') + '\n';

      if (options.stdout) {
        console.log(content);
      } else {
        const outputPath = path.resolve(options.output);
        if (fs.existsSync(outputPath) && !options.overwrite) {
          const { overwrite } = await inquirer.prompt([{
            type: 'confirm',
            name: 'overwrite',
            message: `File ${outputPath} already exists. Overwrite?`,
            default: false,
          }]);
          if (!overwrite) {
            console.log(chalk.yellow('Decryption cancelled.'));
            db.close();
            return;
          }
        }
        fs.writeFileSync(outputPath, content);
        console.log(chalk.green(`✓ Decrypted ${secrets.length} secrets to ${outputPath}`));
      }

      db.close();
    } catch (err: any) {
      console.error(chalk.red(`Error: ${err.message}`));
      process.exit(1);
    }
  });
