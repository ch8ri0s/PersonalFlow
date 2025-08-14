// Simple Gmail environment variable checker
console.log('=== Gmail Environment Check ===');

const requiredEnvs = [
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET', 
  'GOOGLE_REDIRECT_URI'
];

let allPresent = true;

requiredEnvs.forEach(envVar => {
  const value = process.env[envVar];
  if (value) {
    console.log(`✅ ${envVar}: ${envVar.includes('SECRET') ? value.substring(0, 10) + '...' : value}`);
  } else {
    console.log(`❌ ${envVar}: NOT SET`);
    allPresent = false;
  }
});

if (allPresent) {
  console.log('\n🎉 All Gmail environment variables are configured!');
} else {
  console.log('\n⚠️  Some Gmail environment variables are missing.');
  console.log('Gmail OAuth will not work without these variables.');
  console.log('\nAdd them to your .env file:');
  console.log('GOOGLE_CLIENT_ID="your-client-id"');
  console.log('GOOGLE_CLIENT_SECRET="your-client-secret"');
  console.log('GOOGLE_REDIRECT_URI="http://localhost:8080/auth/google/callback"');
}