import { Command } from 'commander';
import chalk from 'chalk';
import { ConfigManager } from '../../core/config';
import { DatabaseManager } from '../../core/database';
import { EncryptionEngine } from '../../core/encryption';
import { getAdapter } from '../../adapters';
import { GitManager } from '../../core/git';

export const pullCommand = new Command('pull')
  .description('Pull secrets from a secret store and update local encrypted store')
  .argument('[environment]', 'Environment to pull into', 'development')
  .option('-s, --store <store-id>', 'Store configuration ID to use')
  .option('--store-type <type>', 'Store type')
  .option('--dry-run', 'Show what would be pulled without updating local store')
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
      } else if (options.storeType) {
        const configs = db.listStoreConfigs(project.id).filter(sc => sc.storeType === options.storeType);
        storeConfig = configs[0];
      } else {
        storeConfig = db.getDefaultStoreConfig(project.id);
        if (!storeConfig) {
          const allConfigs = db.listStoreConfigs(project.id);
          if (allConfigs.length === 0) {
            console.error(chalk.red('No store configured.'));
            db.close();
            process.exit(1);
          }
          storeConfig = allConfigs[0];
        }
      }

      if (!storeConfig) {
        console.error(chalk.red('Store configuration not found.'));
        db.close();
        process.exit(1);
      }

      const adapter = getAdapter(storeConfig.storeType);
      const storeConfigParsed = JSON.parse(storeConfig.config);

      const existingSecrets = db.getSecrets(env.id);
      const keys = existingSecrets.map(s => s.key);

      if (keys.length === 0) {
        console.log(chalk.yellow(`No secrets configured for "${environment}". Pulling all available...`));
      }

      console.log(chalk.cyan(`Pulling secrets from ${storeConfig.storeType}...`));
      const result = await adapter.pull(keys, storeConfigParsed);

      if (result.secrets.length === 0) {
        console.log(chalk.yellow('No secrets pulled.'));
        db.close();
        return;
      }

      if (options.dryRun) {
        console.log(chalk.cyan(`\nDry run - would update ${result.secrets.length} secrets:`));
        for (const s of result.secrets) {
          console.log(chalk.cyan(`  ${s.key}=${'*'.repeat(Math.min(s.value.length, 20))}`));
        }
        db.close();
        return;
      }

      let updatedCount = 0;
      for (const secret of result.secrets) {
        const encrypted = engine.encrypt(secret.value);
        db.upsertSecret(
          env.id,
          secret.key,
          Buffer.from(encrypted.ciphertext, 'hex'),
          Buffer.from(encrypted.iv, 'hex'),
          Buffer.from(encrypted.authTag, 'hex')
        );
        updatedCount++;
      }

      db.addAuditLog(null, 'pull', 'environment', env.id,
        JSON.stringify({ environment, store: storeConfig.storeType, count: updatedCount }));

      const git = new GitManager();
      if (config.autoCommit) {
        await git.commit(`chore(envmesh): pull secrets from ${storeConfig.storeType} for ${environment}`);
      }

      db.close();
      console.log(chalk.green(`✓ Pulled and updated ${updatedCount} secrets from ${result.store}`));
    } catch (err: any) {
      console.error(chalk.red(`Error: ${err.message}`));
      process.exit(1);
    }
  });
