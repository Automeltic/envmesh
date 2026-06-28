import { Command } from 'commander';
import inquirer from 'inquirer';
import chalk from 'chalk';
import { ConfigManager } from '../../core/config';
import { DatabaseManager } from '../../core/database';
import { listAdapterNames, getAdapter } from '../../adapters';

export const configCommand = new Command('config')
  .description('Manage EnvMesh configuration');

const storeCommand = new Command('store')
  .description('Manage secret store configurations');

storeCommand
  .command('add')
  .description('Add a new secret store configuration')
  .option('--store-type <type>', 'Store type')
  .option('--default', 'Set as default store')
  .action(async (options) => {
    try {
      const configManager = new ConfigManager();
      if (!configManager.configExists()) {
        console.error(chalk.red('No EnvMesh project found. Run "envmesh init" first.'));
        process.exit(1);
      }

      const db = new DatabaseManager();
      await db.init();
      const config = configManager.loadConfig();
      const project = db.getProjectByName(config.projectName);
      if (!project) {
        console.error(chalk.red('Project not found.'));
        db.close();
        process.exit(1);
      }

      const answers = await inquirer.prompt([
        {
          type: 'list',
          name: 'storeType',
          message: 'Store type:',
          choices: listAdapterNames(),
          when: !options.storeType,
        },
        {
          type: 'confirm',
          name: 'isDefault',
          message: 'Set as default store?',
          default: true,
          when: options.default === undefined,
        },
      ]);

      const storeType = options.storeType || answers.storeType;
      const isDefault = options.default !== undefined ? options.default : answers.isDefault;

      const adapter = getAdapter(storeType);
      const configPrompts: any[] = [];

      if (storeType === 'aws-secrets-manager') {
        configPrompts.push(
          { type: 'input', name: 'region', message: 'AWS Region:', default: process.env.AWS_REGION || 'us-east-1' },
          { type: 'input', name: 'accessKeyId', message: 'AWS Access Key ID:', default: process.env.AWS_ACCESS_KEY_ID || '' },
          { type: 'password', name: 'secretAccessKey', message: 'AWS Secret Access Key:', default: process.env.AWS_SECRET_ACCESS_KEY || '' },
        );
      } else if (storeType === 'gcp-secret-manager') {
        configPrompts.push(
          { type: 'input', name: 'projectId', message: 'GCP Project ID:' },
        );
      } else if (storeType === 'vault') {
        configPrompts.push(
          { type: 'input', name: 'endpoint', message: 'Vault endpoint:', default: process.env.VAULT_ADDR || 'http://127.0.0.1:8200' },
          { type: 'password', name: 'token', message: 'Vault token:', default: process.env.VAULT_TOKEN || '' },
          { type: 'input', name: 'mountPath', message: 'Mount path:', default: 'secret' },
          { type: 'input', name: 'basePath', message: 'Base path:', default: 'envmesh' },
        );
      } else if (storeType === 'azure-key-vault') {
        configPrompts.push(
          { type: 'input', name: 'vaultName', message: 'Azure Key Vault name:' },
          { type: 'input', name: 'tenantId', message: 'Azure Tenant ID:' },
          { type: 'input', name: 'clientId', message: 'Azure Client ID:' },
          { type: 'password', name: 'clientSecret', message: 'Azure Client Secret:' },
        );
      }

      const storeAnswers = await inquirer.prompt(configPrompts);

      db.createStoreConfig(project.id, storeType, storeAnswers, isDefault);
      console.log(chalk.green(`✓ Store configuration for "${storeType}" added.`));

      db.close();
    } catch (err: any) {
      console.error(chalk.red(`Error: ${err.message}`));
      process.exit(1);
    }
  });

storeCommand
  .command('list')
  .description('List all store configurations')
  .action(async () => {
    try {
      const configManager = new ConfigManager();
      if (!configManager.configExists()) {
        console.error(chalk.red('No EnvMesh project found.'));
        process.exit(1);
      }

      const db = new DatabaseManager();
      await db.init();
      const config = configManager.loadConfig();
      const project = db.getProjectByName(config.projectName);
      if (!project) {
        console.error(chalk.red('No EnvMesh project found.'));
        db.close();
        process.exit(1);
      }

      const configs = db.listStoreConfigs(project.id);
      if (configs.length === 0) {
        console.log(chalk.yellow('No store configurations.'));
      } else {
        console.log(chalk.bold('\nStore Configurations:\n'));
        for (const sc of configs) {
          const parsed = JSON.parse(sc.config);
          console.log(`  ${chalk.cyan(sc.id.substring(0, 8))}...  ${chalk.bold(sc.storeType)}${sc.isDefault ? chalk.green(' (default)') : ''}`);
          console.log(`    ${JSON.stringify(parsed, null, 2).replace(/"([^"]+)":/g, '$1:').replace(/"/g, '').replace(/{|}/g, '').trim()}`);
          console.log();
        }
      }

      db.close();
    } catch (err: any) {
      console.error(chalk.red(`Error: ${err.message}`));
      process.exit(1);
    }
  });

storeCommand
  .command('remove')
  .description('Remove a store configuration')
  .argument('<id>', 'Store configuration ID')
  .action(async (id) => {
    try {
      const db = new DatabaseManager();
      await db.init();
      const config = db.getStoreConfig(id);
      if (!config) {
        console.error(chalk.red(`Store config "${id}" not found.`));
        db.close();
        process.exit(1);
      }
      db.deleteStoreConfig(id);
      console.log(chalk.green(`✓ Store configuration removed.`));
      db.close();
    } catch (err: any) {
      console.error(chalk.red(`Error: ${err.message}`));
      process.exit(1);
    }
  });

storeCommand
  .command('test')
  .description('Test connection to a store')
  .argument('<id>', 'Store configuration ID')
  .action(async (id) => {
    try {
      const db = new DatabaseManager();
      await db.init();
      const config = db.getStoreConfig(id);
      if (!config) {
        console.error(chalk.red(`Store config "${id}" not found.`));
        db.close();
        process.exit(1);
      }

      const adapter = getAdapter(config.storeType);
      const parsed = JSON.parse(config.config);
      console.log(chalk.cyan(`Testing connection to ${config.storeType}...`));
      const ok = await adapter.testConnection(parsed);
      if (ok) {
        console.log(chalk.green('✓ Connection successful!'));
      } else {
        console.log(chalk.red('✗ Connection failed.'));
      }
      db.close();
    } catch (err: any) {
      console.error(chalk.red(`Error: ${err.message}`));
      process.exit(1);
    }
  });

configCommand.addCommand(storeCommand);

const envCommand = new Command('environment')
  .description('Manage environments');

envCommand
  .command('create')
  .description('Create a new environment')
  .argument('<name>', 'Environment name')
  .action(async (name) => {
    try {
      const configManager = new ConfigManager();
      if (!configManager.configExists()) {
        console.error(chalk.red('No EnvMesh project found.'));
        process.exit(1);
      }

      const db = new DatabaseManager();
      await db.init();
      const config = configManager.loadConfig();
      const project = db.getProjectByName(config.projectName);
      if (!project) {
        console.error(chalk.red('Project not found.'));
        db.close();
        process.exit(1);
      }

      const existing = db.getEnvironmentByName(project.id, name);
      if (existing) {
        console.error(chalk.red(`Environment "${name}" already exists.`));
        db.close();
        process.exit(1);
      }

      db.createEnvironment(project.id, name);
      console.log(chalk.green(`✓ Environment "${name}" created.`));
      db.close();
    } catch (err: any) {
      console.error(chalk.red(`Error: ${err.message}`));
      process.exit(1);
    }
  });

envCommand
  .command('list')
  .description('List all environments')
  .action(async () => {
    try {
      const configManager = new ConfigManager();
      if (!configManager.configExists()) {
        console.error(chalk.red('No EnvMesh project found.'));
        process.exit(1);
      }

      const db = new DatabaseManager();
      await db.init();
      const config = configManager.loadConfig();
      const project = db.getProjectByName(config.projectName);
      if (!project) {
        console.error(chalk.red('Project not found.'));
        db.close();
        process.exit(1);
      }

      const envs = db.getEnvironments(project.id);
      console.log(chalk.bold('\nEnvironments:\n'));
      for (const env of envs) {
        const secretCount = db.getSecrets(env.id).length;
        console.log(`  ${chalk.cyan(env.name)}${env.isDefault ? chalk.green(' (default)') : ''}  ${chalk.grey(`${secretCount} secrets`)}`);
      }
      console.log();
      db.close();
    } catch (err: any) {
      console.error(chalk.red(`Error: ${err.message}`));
      process.exit(1);
    }
  });

configCommand.addCommand(envCommand);
