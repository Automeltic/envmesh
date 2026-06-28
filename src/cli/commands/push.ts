import { Command } from 'commander';
import inquirer from 'inquirer';
import chalk from 'chalk';
import { ConfigManager } from '../../core/config';
import { DatabaseManager } from '../../core/database';
import { EncryptionEngine } from '../../core/encryption';
import { getAdapter, listAdapterNames } from '../../adapters';
import { GitManager } from '../../core/git';

export const pushCommand = new Command('push')
  .description('Push encrypted secrets to a configured secret store')
  .argument('[environment]', 'Environment to push', 'development')
  .option('-s, --store <store-id>', 'Store configuration ID to use')
  .option('--store-type <type>', 'Store type (aws-secrets-manager, gcp-secret-manager, vault, azure-key-vault)')
  .option('--dry-run', 'Show what would be pushed without actually pushing')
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

      let storeConfig;
      if (options.store) {
        storeConfig = db.getStoreConfig(options.store);
        if (!storeConfig) {
          console.error(chalk.red(`Store config "${options.store}" not found.`));
          db.close();
          process.exit(1);
        }
      } else if (options.storeType) {
        const configs = db.listStoreConfigs(project.id).filter(sc => sc.storeType === options.storeType);
        if (configs.length === 0) {
          console.error(chalk.red(`No store config found for type "${options.storeType}". Add one with "envmesh config store add".`));
          db.close();
          process.exit(1);
        }
        storeConfig = configs[0];
      } else {
        storeConfig = db.getDefaultStoreConfig(project.id);
        if (!storeConfig) {
          const allConfigs = db.listStoreConfigs(project.id);
          if (allConfigs.length === 0) {
            console.error(chalk.red('No store configured. Add one with "envmesh config store add".'));
            db.close();
            process.exit(1);
          }
          storeConfig = allConfigs[0];
        }
      }

      const secrets = db.getSecrets(env.id);
      if (secrets.length === 0) {
        console.log(chalk.yellow(`No secrets in "${environment}" to push.`));
        db.close();
        return;
      }

      const adapter = getAdapter(storeConfig.storeType);
      const storeConfigParsed = JSON.parse(storeConfig.config);

      const secretEntries = secrets.map(s => ({
        key: s.key,
        value: engine.decrypt({
          ciphertext: s.encryptedValue.toString('hex'),
          iv: s.iv.toString('hex'),
          authTag: s.authTag.toString('hex'),
        }),
      }));

      if (options.dryRun) {
        console.log(chalk.cyan(`\nDry run - would push ${secretEntries.length} secrets to ${storeConfig.storeType}:`));
        for (const s of secretEntries) {
          console.log(chalk.cyan(`  ${s.key}=${'*'.repeat(Math.min(s.value.length, 20))}`));
        }
        db.close();
        return;
      }

      console.log(chalk.cyan(`Pushing ${secretEntries.length} secrets to ${storeConfig.storeType}...`));
      const result = await adapter.push(secretEntries, storeConfigParsed);

      if (result.success) {
        console.log(chalk.green(`✓ Successfully pushed ${result.pushedCount} secrets to ${result.store}`));
      } else {
        console.log(chalk.yellow(`Pushed ${result.pushedCount} secrets with ${result.errors?.length || 0} error(s):`));
        for (const err of result.errors || []) {
          console.log(chalk.red(`  ${err}`));
        }
      }

      db.addAuditLog(null, 'push', 'environment', env.id,
        JSON.stringify({ environment, store: storeConfig.storeType, count: result.pushedCount }));

      const git = new GitManager();
      if (config.autoCommit) {
        await git.commit(`chore(envmesh): push secrets to ${storeConfig.storeType} for ${environment}`);
      }

      db.close();
    } catch (err: any) {
      console.error(chalk.red(`Error: ${err.message}`));
      process.exit(1);
    }
  });
