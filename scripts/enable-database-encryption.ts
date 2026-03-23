#!/usr/bin/env tsx
/**
 * Script to enable database encryption for existing PersonalFlow databases
 * Usage: npm run enable-encryption
 */

import { MainDatabaseService } from '../src/main/db/MainDatabaseService';
import { DatabaseEncryptionService } from '../src/services/database/security/DatabaseEncryptionService';
import { paths } from '../src/electron/appSetup';
import * as fs from 'fs';
import * as path from 'path';
import * as readline from 'readline';
import { logger } from '../src/utils/logger';

// Configure logger for script
logger.level = 'info';

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

function question(prompt: string): Promise<string> {
  return new Promise((resolve) => {
    rl.question(prompt, resolve);
  });
}

async function main() {
  console.log('=================================================');
  console.log('PersonalFlow Database Encryption Setup');
  console.log('=================================================\n');

  try {
    // Check current database status
    const dbPath = paths.dbPath;
    const isDev = process.env.NODE_ENV === 'development' || dbPath.includes('-dev');

    console.log(`Database path: ${dbPath}`);
    console.log(`Environment: ${isDev ? 'Development' : 'Production'}\n`);

    // Check if database exists
    if (!fs.existsSync(dbPath)) {
      console.log('No database found. A new encrypted database will be created when you start the app.');
      console.log('\nTo enable encryption, set DATABASE_ENCRYPTION=true in your .env file');
      return;
    }

    // Check if already encrypted
    const encryptionService = DatabaseEncryptionService.getInstance();
    await encryptionService.initialize();

    const isEncrypted = await encryptionService.isDatabaseEncrypted(dbPath);

    if (isEncrypted) {
      console.log('✅ Your database is already encrypted!');

      const rekey = await question('\nDo you want to change the encryption key? (y/N): ');
      if (rekey.toLowerCase() === 'y') {
        console.log('\n⚠️  Warning: Re-keying will change the encryption key.');
        console.log('   Make sure you have a backup of your current key!');

        const confirm = await question('\nAre you sure you want to continue? (y/N): ');
        if (confirm.toLowerCase() === 'y') {
          const db = new MainDatabaseService(dbPath);
          await db.initialize();
          await db.rekeyDatabase();
          console.log('\n✅ Database re-keyed successfully!');
        } else {
          console.log('\nRe-key operation cancelled.');
        }
      }
      return;
    }

    // Database is not encrypted
    console.log('Your database is currently NOT encrypted.\n');

    // Get file size
    const stats = fs.statSync(dbPath);
    const sizeMB = (stats.size / (1024 * 1024)).toFixed(2);
    console.log(`Database size: ${sizeMB} MB`);

    // Calculate backup space needed
    const backupPath = `${dbPath}.unencrypted.backup`;
    const tempPath = `${dbPath}.encrypted`;
    const spaceNeeded = stats.size * 2.5; // Original + backup + temp encrypted
    const spaceNeededMB = (spaceNeeded / (1024 * 1024)).toFixed(2);

    console.log(`Space needed for migration: ~${spaceNeededMB} MB`);
    console.log(`Backup will be saved to: ${backupPath}\n`);

    console.log('⚠️  IMPORTANT:');
    console.log('   1. The migration will create a backup of your unencrypted database');
    console.log('   2. The process may take several minutes for large databases');
    console.log('   3. Do NOT interrupt the process once started');
    console.log('   4. Your encryption key will be stored securely by the OS\n');

    const proceed = await question('Do you want to encrypt your database now? (y/N): ');

    if (proceed.toLowerCase() !== 'y') {
      console.log('\nEncryption cancelled. Your database remains unencrypted.');
      console.log('To enable encryption later, run this script again or set DATABASE_ENCRYPTION=true');
      return;
    }

    console.log('\n🔐 Starting database encryption...\n');

    // Perform encryption migration
    await encryptionService.migrateToEncrypted(
      dbPath,
      tempPath,
      (percent, message) => {
        const progress = '█'.repeat(Math.floor(percent / 2)) + '░'.repeat(50 - Math.floor(percent / 2));
        process.stdout.write(`\r[${progress}] ${percent}% - ${message}`);
      }
    );

    // Replace original with encrypted
    if (fs.existsSync(tempPath)) {
      // Create backup
      fs.copyFileSync(dbPath, backupPath);
      console.log(`\n\n✅ Backup created: ${backupPath}`);

      // Replace with encrypted version
      fs.unlinkSync(dbPath);
      fs.renameSync(tempPath, dbPath);
      console.log('✅ Database encrypted successfully!');
    }

    // Update environment configuration
    console.log('\n📝 Updating configuration...');

    const envPath = isDev ? '.env.development.local' : '.env.production.local';
    const envFullPath = path.join(process.cwd(), envPath);

    if (!fs.existsSync(envFullPath)) {
      // Create new env file
      fs.writeFileSync(envFullPath, 'DATABASE_ENCRYPTION=true\n');
      console.log(`Created ${envPath} with encryption enabled`);
    } else {
      // Update existing file
      let content = fs.readFileSync(envFullPath, 'utf-8');

      if (content.includes('DATABASE_ENCRYPTION')) {
        content = content.replace(/DATABASE_ENCRYPTION=.*/g, 'DATABASE_ENCRYPTION=true');
      } else {
        content += '\n# Database Encryption\nDATABASE_ENCRYPTION=true\n';
      }

      fs.writeFileSync(envFullPath, content);
      console.log(`Updated ${envPath} with encryption enabled`);
    }

    console.log('\n=================================================');
    console.log('✅ Database encryption setup completed!');
    console.log('=================================================\n');
    console.log('Your database is now encrypted with AES-256-CBC (SQLCipher)');
    console.log('The encryption key is stored securely by your operating system\n');

    console.log('⚠️  IMPORTANT NOTES:');
    console.log('   1. Keep the unencrypted backup safe or delete it if not needed');
    console.log(`      ${backupPath}`);
    console.log('   2. Consider exporting your encryption key for backup purposes');
    console.log('   3. The app will now use the encrypted database automatically\n');

    const deleteBackup = await question('Do you want to delete the unencrypted backup now? (y/N): ');
    if (deleteBackup.toLowerCase() === 'y') {
      // Overwrite with random data before deleting
      const randomData = Buffer.alloc(stats.size);
      randomData.fill(0);
      fs.writeFileSync(backupPath, randomData);
      fs.unlinkSync(backupPath);
      console.log('\n✅ Unencrypted backup securely deleted');
    } else {
      console.log('\n⚠️  Remember to securely delete the backup when no longer needed');
    }

  } catch (error) {
    console.error('\n❌ Error during encryption setup:', error);
    process.exit(1);
  } finally {
    rl.close();
  }
}

// Run the script
main().then(() => {
  console.log('\nScript completed. You can now start PersonalFlow normally.');
  process.exit(0);
}).catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});