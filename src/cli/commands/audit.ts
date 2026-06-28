import { Command } from 'commander';
import chalk from 'chalk';
import { ConfigManager } from '../../core/config';
import { DatabaseManager } from '../../core/database';
import { GitManager } from '../../core/git';

export const auditCommand = new Command('audit')
  .description('View audit trail of all secret operations')
  .option('-p, --project <id>', 'Filter by project ID')
  .option('-l, --limit <number>', 'Number of entries to show', '50')
  .option('--git-log', 'Show git history instead of database audit log')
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

      if (options.gitLog) {
        const git = new GitManager();
        const log = await git.getLog(parseInt(options.limit));
        if (log.length === 0) {
          console.log(chalk.yellow('No git history found.'));
        } else {
          console.log(chalk.bold('\nGit History:\n'));
          for (const entry of log) {
            console.log(chalk.cyan(`${entry.hash.substring(0, 8)}`), chalk.grey(entry.date));
            console.log(`  ${entry.message}`);
            console.log(`  ${chalk.grey(`${entry.authorName} <${entry.authorEmail}>`)}`);
            console.log();
          }
        }
      } else {
        const logs = db.listAuditLogs(
          options.project || project?.id,
          parseInt(options.limit)
        );

        if (logs.length === 0) {
          console.log(chalk.yellow('No audit log entries found.'));
        } else {
          console.log(chalk.bold('\nAudit Log:\n'));
          for (const log of logs) {
            const date = new Date(log.createdAt).toLocaleString();
            console.log(chalk.cyan(`[${date}]`), chalk.bold(log.action));
            console.log(`  Target: ${log.targetType}${log.targetId ? ` (${log.targetId.substring(0, 8)}...)` : ''}`);
            if (log.details) {
              try {
                const details = JSON.parse(log.details);
                console.log(`  Details: ${JSON.stringify(details, null, 2)}`);
              } catch {
                console.log(`  Details: ${log.details}`);
              }
            }
            console.log();
          }
        }
      }

      db.close();
    } catch (err: any) {
      console.error(chalk.red(`Error: ${err.message}`));
      process.exit(1);
    }
  });
