import { Command } from 'commander';
import chalk from 'chalk';
import { ConfigManager } from '../../core/config';
import { DatabaseManager } from '../../core/database';
import { EncryptionEngine } from '../../core/encryption';
import { getAdapter } from '../../adapters';

export const diffCommand = new Command('diff')
  .description('Show differences between local encrypted state and remote secret store')
  .argument('[environment]', 'Environment to diff', 'development')
  .option('-s, --store <store-id>', 'Store configuration ID')
  .option('--store-type <type>', 'Store type')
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
        const configs: any[] = db.listStoreConfigs(project.id).filter((sc: any) => sc.storeType === options.storeType);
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

      const localSecrets = db.getSecrets(env.id);
      const localMap = new Map<string, string>();
      for (const s of localSecrets) {
        localMap.set(s.key, engine.decrypt({
          ciphertext: s.encryptedValue.toString('hex'),
          iv: s.iv.toString('hex'),
          authTag: s.authTag.toString('hex'),
        }));
      }

      const result = await adapter.pull(Array.from(localMap.keys()), storeConfigParsed);
      const remoteMap = new Map<string, string>(result.secrets.map((s: any) => [s.key, s.value]));

      let hasDiff = false;

      for (const [key, localVal] of localMap) {
        const remoteVal = remoteMap.get(key);
        if (remoteVal === undefined) {
          console.log(chalk.red(`  - ${key} (local only, missing in remote)`));
          hasDiff = true;
        } else if (localVal !== remoteVal) {
          console.log(chalk.yellow(`  ~ ${key} (values differ)`));
          console.log(chalk.grey(`    local:  ${(localVal as string).substring(0, 20)}...`));
          console.log(chalk.grey(`    remote: ${(remoteVal as string).substring(0, 20)}...`));
          hasDiff = true;
        }
      }

      for (const [key] of remoteMap) {
        if (!localMap.has(key)) {
          console.log(chalk.cyan(`  + ${key} (remote only)`));
          hasDiff = true;
        }
      }

      if (!hasDiff) {
        console.log(chalk.green('✓ Local state matches remote store. No differences found.'));
      }

      db.close();
    } catch (err: any) {
      console.error(chalk.red(`Error: ${err.message}`));
      process.exit(1);
    }
  });
