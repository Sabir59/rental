// Try different import paths
try {
  const { PropertyType } = require('@prisma/client');
  console.log('✅ Found in @prisma/client:', PropertyType);
} catch (e) {
  console.log('❌ Not in @prisma/client:', e.message);
}

try {
  const { PropertyType } = require('./generated/prisma');
  console.log('✅ Found in ./generated/prisma:', PropertyType);
} catch (e) {
  console.log('❌ Not in ./generated/prisma:', e.message);
}

try {
  const { PropertyType } = require('../generated/prisma');
  console.log('✅ Found in ../generated/prisma:', PropertyType);
} catch (e) {
  console.log('❌ Not in ../generated/prisma:', e.message);
}