import simpleGit from 'simple-git';
import path from 'path';
import fs from 'fs';

export class GitManager {
  private git;
  private repoPath: string;

  constructor(repoPath?: string) {
    this.repoPath = repoPath || process.cwd();
    this.git = simpleGit(this.repoPath);
  }

  async isRepo(): Promise<boolean> {
    try {
      await this.git.status();
      return true;
    } catch {
      return false;
    }
  }

  async initRepo(): Promise<void> {
    if (!(await this.isRepo())) {
      await this.git.init();
    }
    const envmeshDir = path.join(this.repoPath, '.envmesh');
    if (!fs.existsSync(envmeshDir)) {
      fs.mkdirSync(envmeshDir, { recursive: true });
    }
    const gitignorePath = path.join(this.repoPath, '.gitignore');
    if (fs.existsSync(gitignorePath)) {
      const content = fs.readFileSync(gitignorePath, 'utf8');
      if (!content.includes('.envmesh/master.key')) {
        fs.appendFileSync(gitignorePath, '\n# EnvMesh\n.envmesh/master.key\n.envmesh/*.db\n.envmesh/*.db-journal\n.envmesh/encrypted/\n.envmesh/store-configs/\n');
      }
    }
  }

  async add(files: string | string[]): Promise<void> {
    await this.git.add(files);
  }

  async commit(message: string): Promise<void> {
    const status = await this.git.status();
    if (status.staged.length > 0 || status.modified.length > 0) {
      await this.git.add('.envmesh/');
      await this.git.commit(message);
    }
  }

  async tag(tagName: string): Promise<void> {
    await this.git.addTag(tagName);
  }

  async getLog(limit: number = 50): Promise<any[]> {
    const log = await this.git.log({ maxCount: limit });
    return log.all.map(entry => ({
      hash: entry.hash,
      date: entry.date,
      message: entry.message,
      authorName: entry.author_name,
      authorEmail: entry.author_email,
    }));
  }

  async diff(hash1?: string, hash2?: string): Promise<string> {
    if (hash1 && hash2) {
      return await this.git.diff([hash1, hash2]);
    }
    return await this.git.diff();
  }

  async getStatus(): Promise<any> {
    return await this.git.status();
  }

  async hasChanges(): Promise<boolean> {
    const status = await this.git.status();
    return status.staged.length > 0 || status.modified.length > 0 || status.not_added.length > 0;
  }
}
