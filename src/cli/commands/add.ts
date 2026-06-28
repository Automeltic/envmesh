import { Command } from 'commander';
import inquirer from 'inquirer';
import chalk from 'chalk';
import { ConfigManager } from '../../core/config';
import { DatabaseManager } from '../../core/database';
import { EncryptionEngine } from '../../core/encryption';
import { GitManager } from '../../core/git';

export const addCommand = new Command('add')
  .description('Add or update an environment variable')
  .argument('[key]', 'Variable name')
  .argument('[value]', 'Variable value')
  .option('-e, --environment <name>', 'Environment name', 'development')
  .option('--rotation-policy <policy>', 'Rotation policy JSON (e.g. {"schedule":"30d"})')
  .action(async (key, value, options) => {
    try {
      const configManager = new ConfigManager();
      if (!configManager.configExists()) {
        console.error(chalk.red('No EnvMesh project found. Run "envmesh init" first.'));
        process.exit(1);
      }

      const config = configManager.loadConfig();
      const masterKey = configManager.loadMasterKey();
      const engine = new EncryptionEngine(masterKey);
      const db = new DatabaseManager();
      await db.init();

      const project = db.getProjectByName(config.projectName);
      if (!project) {
        console.error(chalk.red(`Project "${config.projectName}" not found in database.`));
        db.close();
        process.exit(1);
      }

      const env = db.getEnvironmentByName(project.id, options.environment);
      if (!env) {
        console.error(chalk.red(`Environment "${options.environment}" not found. Available: ${db.getEnvironments(project.id).map(e => e.name).join(', ')}`));
        db.close();
        process.exit(1);
      }

      if (!key) {
        const answers = await inquirer.prompt([{
          type: 'input',
          name: 'key',
          message: 'Variable name:',
          validate: (input: string) => input.trim() ? true : 'Variable name is required',
        }]);
        key = answers.key;
      }

      if (!value) {
        const answers = await inquirer.prompt([{
          type: 'password',
          name: 'value',
          message: `Value for ${key}:`,
          mask: '*',
        }]);
        value = answers.value;
      }

      const encrypted = engine.encrypt(value);
      const rotationPolicy = options.rotationPolicy || null;

      db.upsertSecret(
        env.id,
        key,
        Buffer.from(encrypted.ciphertext, 'hex'),
        Buffer.from(encrypted.iv, 'hex'),
        Buffer.from(encrypted.authTag, 'hex'),
        rotationPolicy
      );

      db.addAuditLog(null, 'create-secret', 'secret', null, JSON.stringify({ key, environment: options.environment }));

      const git = new GitManager();
      if (config.autoCommit) {
        await git.commit(`chore(envmesh): add/update secret ${key} in ${options.environment}`);
      }

      db.close();
      console.log(chalk.green(`✓ Secret "${key}" added/updated in "${options.environment}" environment.`));
    } catch (err: any) {
      console.error(chalk.red(`Error: ${err.message}`));
      process.exit(1);
    }
  });
