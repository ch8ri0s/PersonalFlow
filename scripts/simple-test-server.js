#!/usr/bin/env node

/**
 * Simple Test Server - Minimal PersonalFlow test server without encryption
 */

const express = require('express');
const cors = require('cors');
const path = require('path');
const sqlite3 = require('sqlite3');

const app = express();
app.use(cors());
app.use(express.json());

// Colors for logging
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  cyan: '\x1b[36m',
};

function log(message, color = colors.reset) {
  console.log(`${color}[${new Date().toISOString()}] ${message}${colors.reset}`);
}

// Simple database setup
let db = null;

async function initializeDatabase() {
  return new Promise((resolve, reject) => {
    const dbPath = '/Users/olivier/Library/Application Support/personalflow/database.db';
    log(`Connecting to PersonalFlow database: ${dbPath}`, colors.cyan);
    db = new sqlite3.Database(dbPath, sqlite3.OPEN_READONLY, (err) => {
      if (err) {
        reject(err);
        return;
      }
      
      log('✓ Connected to PersonalFlow database (read-only)', colors.green);
      resolve(db);
    });
  });
}

// API Routes

// Health check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    database: db ? 'connected' : 'disconnected'
  });
});

// List all contacts
app.get('/api/contacts', (req, res) => {
  if (!db) {
    return res.status(500).json({ error: 'Database not initialized' });
  }
  
  const limit = parseInt(req.query.limit) || 50;
  db.all('SELECT * FROM contacts LIMIT ?', [limit], (err, rows) => {
    if (err) {
      log(`Error listing contacts: ${err.message}`, colors.red);
      res.status(500).json({ error: err.message });
    } else {
      res.json({
        success: true,
        data: rows,
        count: rows.length
      });
    }
  });
});

// Create a new contact (disabled for read-only access)
app.post('/api/contacts', (req, res) => {
  res.status(403).json({ 
    error: 'Database is read-only. Cannot create contacts.',
    message: 'Connected to live PersonalFlow database in read-only mode for safety.'
  });
});

// Simple duplicate finding (basic string matching)
app.post('/api/contacts/find-duplicates', (req, res) => {
  if (!db) {
    return res.status(500).json({ error: 'Database not initialized' });
  }
  
  const { contact } = req.body;
  const { first_name, last_name, email } = contact;
  
  // Simple duplicate detection based on exact matches
  let query = 'SELECT * FROM contacts WHERE ';
  let params = [];
  let conditions = [];
  
  if (email) {
    conditions.push('email = ?');
    params.push(email);
  }
  
  if (first_name && last_name) {
    conditions.push('(first_name = ? AND last_name = ?)');
    params.push(first_name, last_name);
  }
  
  if (conditions.length === 0) {
    return res.json({
      success: true,
      contact,
      duplicates: [],
      count: 0
    });
  }
  
  query += conditions.join(' OR ');
  
  db.all(query, params, (err, rows) => {
    if (err) {
      log(`Error finding duplicates: ${err.message}`, colors.red);
      res.status(500).json({ error: err.message });
    } else {
      log(`✓ Found ${rows.length} potential duplicates`, colors.green);
      res.json({
        success: true,
        contact,
        duplicates: rows,
        count: rows.length
      });
    }
  });
});

// Test deduplication with real contacts (GET version for browser testing)
app.get('/api/test/deduplication', async (req, res) => {
  // Same logic as POST version
  if (!db) {
    return res.status(500).json({ error: 'Database not initialized' });
  }
  
  try {
    // Get all contacts from the real database
    db.all('SELECT * FROM contacts', [], (err, allContacts) => {
      if (err) {
        log(`Error fetching contacts: ${err.message}`, colors.red);
        return res.status(500).json({ error: err.message });
      }
      
      log(`Running deduplication test with ${allContacts.length} real contacts`, colors.cyan);
      
      const testResults = [];
      let duplicatesFound = 0;
      
      // Simple duplicate detection: check each contact against all others
      for (let i = 0; i < allContacts.length; i++) {
        const contact = allContacts[i];
        const duplicates = [];
        
        // Look for potential duplicates
        for (let j = 0; j < allContacts.length; j++) {
          if (i === j) continue; // Skip self
          
          const other = allContacts[j];
          let similarity = 0;
          let reasons = [];
          
          // Name similarity (exact match)
          if (contact.first_name && other.first_name && 
              contact.first_name.toLowerCase() === other.first_name.toLowerCase() &&
              contact.last_name && other.last_name &&
              contact.last_name.toLowerCase() === other.last_name.toLowerCase()) {
            similarity += 80;
            reasons.push('exact name match');
          }
          
          // Email similarity (if both have emails)
          if (contact.email && other.email && 
              contact.email.toLowerCase() === other.email.toLowerCase()) {
            similarity += 90;
            reasons.push('exact email match');
          }
          
          // Phone similarity (if both have phones)
          if (contact.phone && other.phone && 
              contact.phone.replace(/\D/g, '') === other.phone.replace(/\D/g, '')) {
            similarity += 85;
            reasons.push('exact phone match');
          }
          
          // Company similarity (if both have companies)
          if (contact.company && other.company && 
              contact.company.toLowerCase() === other.company.toLowerCase()) {
            similarity += 30;
            reasons.push('same company');
          }
          
          // If similarity is high enough, consider it a duplicate
          if (similarity >= 70) {
            duplicates.push({
              ...other,
              confidence: similarity,
              reasons: reasons
            });
          }
        }
        
        if (duplicates.length > 0) {
          duplicatesFound += duplicates.length;
          testResults.push({
            contact: contact,
            duplicates: duplicates,
            count: duplicates.length
          });
        }
      }
      
      log(`✓ Deduplication complete: found ${duplicatesFound} potential duplicates across ${testResults.length} contacts`, 
          duplicatesFound > 0 ? colors.cyan : colors.green);
      
      res.json({
        success: true,
        method: 'simple_matching',
        totalContacts: allContacts.length,
        contactsWithDuplicates: testResults.length,
        totalDuplicatesFound: duplicatesFound,
        results: testResults
      });
    });
    
  } catch (error) {
    log(`Error running deduplication test: ${error.message}`, colors.red);
    res.status(500).json({ error: error.message });
  }
});

// Test deduplication with real contacts (POST version)
app.post('/api/test/deduplication', async (req, res) => {
  if (!db) {
    return res.status(500).json({ error: 'Database not initialized' });
  }
  
  try {
    // Get all contacts from the real database
    db.all('SELECT * FROM contacts', [], (err, allContacts) => {
      if (err) {
        log(`Error fetching contacts: ${err.message}`, colors.red);
        return res.status(500).json({ error: err.message });
      }
      
      log(`Running deduplication test with ${allContacts.length} real contacts`, colors.cyan);
      
      const testResults = [];
      let duplicatesFound = 0;
      
      // Simple duplicate detection: check each contact against all others
      for (let i = 0; i < allContacts.length; i++) {
        const contact = allContacts[i];
        const duplicates = [];
        
        // Look for potential duplicates
        for (let j = 0; j < allContacts.length; j++) {
          if (i === j) continue; // Skip self
          
          const other = allContacts[j];
          let similarity = 0;
          let reasons = [];
          
          // Name similarity (exact match)
          if (contact.first_name && other.first_name && 
              contact.first_name.toLowerCase() === other.first_name.toLowerCase() &&
              contact.last_name && other.last_name &&
              contact.last_name.toLowerCase() === other.last_name.toLowerCase()) {
            similarity += 80;
            reasons.push('exact name match');
          }
          
          // Email similarity (if both have emails)
          if (contact.email && other.email && 
              contact.email.toLowerCase() === other.email.toLowerCase()) {
            similarity += 90;
            reasons.push('exact email match');
          }
          
          // Phone similarity (if both have phones)
          if (contact.phone && other.phone && 
              contact.phone.replace(/\D/g, '') === other.phone.replace(/\D/g, '')) {
            similarity += 85;
            reasons.push('exact phone match');
          }
          
          // Company similarity (if both have companies)
          if (contact.company && other.company && 
              contact.company.toLowerCase() === other.company.toLowerCase()) {
            similarity += 30;
            reasons.push('same company');
          }
          
          // If similarity is high enough, consider it a duplicate
          if (similarity >= 70) {
            duplicates.push({
              ...other,
              confidence: similarity,
              reasons: reasons
            });
          }
        }
        
        if (duplicates.length > 0) {
          duplicatesFound += duplicates.length;
          testResults.push({
            contact: contact,
            duplicates: duplicates,
            count: duplicates.length
          });
        }
      }
      
      log(`✓ Deduplication complete: found ${duplicatesFound} potential duplicates across ${testResults.length} contacts`, 
          duplicatesFound > 0 ? colors.cyan : colors.green);
      
      res.json({
        success: true,
        method: 'simple_matching',
        totalContacts: allContacts.length,
        contactsWithDuplicates: testResults.length,
        totalDuplicatesFound: duplicatesFound,
        results: testResults
      });
    });
    
  } catch (error) {
    log(`Error running deduplication test: ${error.message}`, colors.red);
    res.status(500).json({ error: error.message });
  }
});

// Clear database (disabled for read-only access)
app.delete('/api/test/clear-database', (req, res) => {
  res.status(403).json({ 
    error: 'Database is read-only. Cannot clear database.',
    message: 'Connected to live PersonalFlow database in read-only mode for safety.'
  });
});

// Start server
async function startServer() {
  const PORT = process.env.PORT || 3002;
  
  try {
    await initializeDatabase();
    
    app.listen(PORT, () => {
      log(`🚀 Simple PersonalFlow Test Server running on http://localhost:${PORT}`, colors.green);
      log(`Available endpoints:`, colors.cyan);
      log(`  GET  /health                     - Server health check`, colors.cyan);
      log(`  GET  /api/contacts               - List contacts`, colors.cyan);
      log(`  POST /api/contacts               - Create contact`, colors.cyan);
      log(`  POST /api/contacts/find-duplicates - Find duplicates`, colors.cyan);
      log(`  DELETE /api/test/clear-database  - Clear test database`, colors.cyan);
    });
  } catch (error) {
    log(`Failed to start server: ${error.message}`, colors.red);
    process.exit(1);
  }
}

// Handle graceful shutdown
process.on('SIGINT', () => {
  log('\nShutting down test server...', colors.cyan);
  if (db) {
    db.close();
  }
  process.exit(0);
});

// Start the server
startServer();