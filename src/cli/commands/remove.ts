import { Command } from 'commander';
import inquirer from 'inquirer';
import chalk from 'chalk';
import { ConfigManager } from '../../core/config';
import { DatabaseManager } from '../../core/database';
import { GitManager } from '../../core/git';

export const removeCommand = new Command('remove')
  .description('Remove a secret from an environment')
  .argument('[key]', 'Variable name to remove')
  .option('-e, --environment <name>', 'Environment name', 'development')
  .option('-f, --force', 'Skip confirmation')
  .action(async (key, options) => {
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

      const env = db.getEnvironmentByName(project.id, options.environment);
      if (!env) {
        console.error(chalk.red(`Environment "${options.environment}" not found.`));
        db.close();
        process.exit(1);
      }

      if (!key) {
        const secrets = db.getSecrets(env.id);
        if (secrets.length === 0) {
          console.log(chalk.yellow('No secrets to remove.'));
          db.close();
          return;
        }
        const answers = await inquirer.prompt([{
          type: 'list',
          name: 'key',
          message: 'Select a secret to remove:',
          choices: secrets.map(s => ({ name: `${s.key} (v${s.version})`, value: s.key })),
        }]);
        key = answers.key;
      }

      const secret = db.getSecret(env.id, key);
      if (!secret) {
        console.error(chalk.red(`Secret "${key}" not found in "${options.environment}".`));
        db.close();
        process.exit(1);
      }

      if (!options.force) {
        const { confirm } = await inquirer.prompt([{
          type: 'confirm',
          name: 'confirm',
          message: `Remove "${key}" from "${options.environment}"?`,
          default: false,
        }]);
        if (!confirm) {
          console.log(chalk.yellow('Removal cancelled.'));
          db.close();
          return;
        }
      }

      db.deleteSecret(env.id, key);
      db.addAuditLog(null, 'delete-secret', 'secret', null, JSON.stringify({ key, environment: options.environment }));

      const git = new GitManager();
      if (config.autoCommit) {
        await git.commit(`chore(envmesh): remove secret ${key} from ${options.environment}`);
      }

      db.close();
      console.log(chalk.green(`✓ Secret "${key}" removed from "${options.environment}".`));
    } catch (err: any) {
      console.error(chalk.red(`Error: ${err.message}`));
      process.exit(1);
    }
  });
