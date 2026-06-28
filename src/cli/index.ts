import { Command } from 'commander';
import { initCommand } from './commands/init';
import { addCommand } from './commands/add';
import { encryptCommand } from './commands/encrypt';
import { decryptCommand } from './commands/decrypt';
import { pushCommand } from './commands/push';
import { pullCommand } from './commands/pull';
import { diffCommand } from './commands/diff';
import { auditCommand } from './commands/audit';
import { ciCommand } from './commands/ci';
import { listCommand } from './commands/list';
import { removeCommand } from './commands/remove';
import { configCommand } from './commands/config';

const program = new Command();

program
  .name('envmesh')
  .description('Secure, version-controlled environment variable management')
  .version('1.0.0');

program.addCommand(initCommand);
program.addCommand(addCommand);
program.addCommand(encryptCommand);
program.addCommand(decryptCommand);
program.addCommand(pushCommand);
program.addCommand(pullCommand);
program.addCommand(diffCommand);
program.addCommand(auditCommand);
program.addCommand(ciCommand);
program.addCommand(listCommand);
program.addCommand(removeCommand);
program.addCommand(configCommand);

export { program };
