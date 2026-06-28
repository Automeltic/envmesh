import { Command } from 'commander';
import inquirer from 'inquirer';
import chalk from 'chalk';
import { ConfigManager } from '../../core/config';
import { DatabaseManager } from '../../core/database';
import { EncryptionEngine } from '../../core/encryption';
import { GitManager } from '../../core/git';

export const initCommand = new Command('init')
  .description('Initialize a new EnvMesh project')
  .option('-n, --name <name>', 'Project name')
  .option('-d, --description <description>', 'Project description')
  .option('--no-git', 'Skip git initialization')
  .option('--passphrase', 'Use a passphrase instead of a generated master key')
  .action(async (options) => {
    try {
      const configManager = new ConfigManager();
      if (configManager.configExists()) {
        console.log(chalk.yellow('EnvMesh is already initialized in this directory.'));
        const { overwrite } = await inquirer.prompt([{
          type: 'confirm',
          name: 'overwrite',
          message: 'Re-initialize? This will overwrite existing config.',
          default: false,
        }]);
        if (!overwrite) return;
      }

      const answers = await inquirer.prompt([
        {
          type: 'input',
          name: 'name',
          message: 'Project name:',
          default: options.name || require('path').basename(process.cwd()),
          when: !options.name,
        },
        {
          type: 'input',
          name: 'description',
          message: 'Project description:',
          default: options.description || '',
          when: !options.description,
        },
      ]);

      const projectName = options.name || answers.name;
      const projectDescription = options.description || answers.description;

      configManager.ensureDir();

      let masterKey: Buffer;
      let keySource: 'file' | 'passphrase' = 'file';

      if (options.passphrase) {
        const { passphrase } = await inquirer.prompt([{
          type: 'password',
          name: 'passphrase',
          message: 'Enter a passphrase (used to derive the master key):',
          validate: (input: string) => input.length >= 8 ? true : 'Passphrase must be at least 8 characters',
        }]);
        const { key, salt } = EncryptionEngine.generateKeyFromPassphrase(passphrase);
        masterKey = key;
        configManager.saveConfig({
          version: '1.0',
          projectName,
          masterKeySource: 'passphrase',
          environments: ['development', 'staging', 'production'],
          autoCommit: true,
        });
        const saltPath = configManager.getMasterKeyPath() + '.salt';
        require('fs').writeFileSync(saltPath, salt, { mode: 0o600 });
        console.log(chalk.green('Master key derived from passphrase.'));
      } else {
        masterKey = EncryptionEngine.generateMasterKey();
        configManager.saveMasterKey(masterKey);
        configManager.saveConfig({
          version: '1.0',
          projectName,
          masterKeySource: 'file',
          environments: ['development', 'staging', 'production'],
          autoCommit: true,
        });
        console.log(chalk.green('Master key generated and saved to .envmesh/master.key'));
      }

      const db = new DatabaseManager();
      await db.init();
      db.createProject(projectName, projectDescription);
      db.close();

      if (options.git !== false) {
        const git = new GitManager();
        await git.initRepo();
        await git.add('.envmesh/');
        await git.commit('chore: initialize EnvMesh project');
        console.log(chalk.green('Git repository initialized and .envmesh/ committed.'));
      }

      console.log(chalk.bold.green(`\n✓ EnvMesh project "${projectName}" initialized successfully!`));
      console.log(chalk.cyan('\nNext steps:'));
      console.log(chalk.cyan('  1. envmesh add <key> <value>    - Add a secret'));
      console.log(chalk.cyan('  2. envmesh push <environment>   - Push secrets to a store'));
      console.log(chalk.cyan('  3. envmesh pull <environment>   - Pull secrets from a store'));
    } catch (err: any) {
      console.error(chalk.red(`Error: ${err.message}`));
      process.exit(1);
    }
  });
