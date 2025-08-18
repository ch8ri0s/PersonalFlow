#!/usr/bin/env python3

"""
PersonalFlow Deduplication E2E Testing Script
This script provides comprehensive testing of the deduplication system
"""

import requests
import json
import time
import sys
from typing import List, Dict, Any, Optional

class Colors:
    RESET = '\033[0m'
    BOLD = '\033[1m'
    RED = '\033[31m'
    GREEN = '\033[32m'
    YELLOW = '\033[33m'
    BLUE = '\033[34m'
    CYAN = '\033[36m'

class PersonalFlowTester:
    def __init__(self, base_url: str = "http://localhost:3001"):
        self.base_url = base_url
        self.session = requests.Session()
        self.session.headers.update({'Content-Type': 'application/json'})

    def log(self, message: str, color: str = Colors.RESET):
        timestamp = time.strftime("%Y-%m-%d %H:%M:%S")
        print(f"{color}[{timestamp}] {message}{Colors.RESET}")

    def log_section(self, title: str):
        print(f"\n{'='*60}")
        self.log(title, Colors.BOLD + Colors.CYAN)
        print('='*60)

    def check_server(self) -> bool:
        """Check if the test server is running"""
        try:
            response = self.session.get(f"{self.base_url}/health")
            if response.status_code == 200:
                self.log("✓ Test server is running", Colors.GREEN)
                return True
        except requests.exceptions.ConnectionError:
            pass
        
        self.log("✗ Test server is not running. Start with: npm run test:server", Colors.RED)
        return False

    def create_contact(self, contact_data: Dict[str, Any]) -> Optional[Dict]:
        """Create a new contact"""
        try:
            response = self.session.post(f"{self.base_url}/api/contacts", json=contact_data)
            result = response.json()
            
            if result.get('success'):
                name = f"{contact_data.get('first_name', '')} {contact_data.get('last_name', '')}"
                self.log(f"✓ Created contact: {name}", Colors.GREEN)
                return result
            else:
                self.log(f"✗ Failed to create contact: {result.get('error', 'Unknown error')}", Colors.RED)
                return None
        except Exception as e:
            self.log(f"✗ Error creating contact: {e}", Colors.RED)
            return None

    def find_duplicates(self, contact: Dict[str, Any], method: str = "vector", threshold: int = 70) -> Optional[Dict]:
        """Find duplicates for a contact"""
        try:
            payload = {
                "contact": contact,
                "method": method,
                "threshold": threshold
            }
            
            response = self.session.post(f"{self.base_url}/api/contacts/find-duplicates", json=payload)
            result = response.json()
            
            if result.get('success'):
                count = result.get('count', 0)
                name = f"{contact.get('first_name', '')} {contact.get('last_name', '')}"
                self.log(f"✓ Found {count} duplicate(s) for {name}", Colors.GREEN)
                return result
            else:
                self.log(f"✗ Failed to find duplicates: {result.get('error', 'Unknown error')}", Colors.RED)
                return None
        except Exception as e:
            self.log(f"✗ Error finding duplicates: {e}", Colors.RED)
            return None

    def list_contacts(self, limit: int = 50) -> Optional[List[Dict]]:
        """List all contacts"""
        try:
            response = self.session.get(f"{self.base_url}/api/contacts?limit={limit}")
            result = response.json()
            
            if result.get('success'):
                contacts = result.get('data', [])
                self.log(f"✓ Retrieved {len(contacts)} contact(s)", Colors.GREEN)
                return contacts
            else:
                self.log(f"✗ Failed to list contacts", Colors.RED)
                return None
        except Exception as e:
            self.log(f"✗ Error listing contacts: {e}", Colors.RED)
            return None

    def clear_database(self) -> bool:
        """Clear the database"""
        try:
            response = self.session.delete(f"{self.base_url}/api/test/clear-database")
            result = response.json()
            
            if result.get('success'):
                self.log("✓ Database cleared", Colors.YELLOW)
                return True
            else:
                self.log(f"✗ Failed to clear database: {result.get('error', 'Unknown error')}", Colors.RED)
                return False
        except Exception as e:
            self.log(f"✗ Error clearing database: {e}", Colors.RED)
            return False

    def run_test_suite(self, method: str = "vector", threshold: int = 70) -> Optional[Dict]:
        """Run the full deduplication test suite"""
        try:
            payload = {
                "method": method,
                "threshold": threshold
            }
            
            response = self.session.post(f"{self.base_url}/api/test/deduplication", json=payload)
            result = response.json()
            
            if result.get('success'):
                summary = result.get('summary', {})
                total = summary.get('total', 0)
                passed = summary.get('passed', 0)
                failed = summary.get('failed', 0)
                pass_rate = summary.get('passRate', 0)
                
                color = Colors.GREEN if pass_rate >= 70 else Colors.YELLOW
                self.log(f"✓ Test suite completed: {passed}/{total} passed ({pass_rate}%)", color)
                return result
            else:
                self.log(f"✗ Test suite failed: {result.get('error', 'Unknown error')}", Colors.RED)
                return None
        except Exception as e:
            self.log(f"✗ Error running test suite: {e}", Colors.RED)
            return None

    def test_contact_variations(self):
        """Test various contact name and email variations"""
        self.log_section("Testing Contact Variations")
        
        # Base contact
        base_contact = {
            "first_name": "Robert",
            "last_name": "Johnson",
            "email": "robert.johnson@company.com",
            "company": "Tech Solutions"
        }
        
        # Create base contact
        self.create_contact(base_contact)
        
        # Test variations
        variations = [
            {
                "first_name": "Bob",
                "last_name": "Johnson", 
                "email": "bob.johnson@company.com",
                "description": "Nickname variation"
            },
            {
                "first_name": "Robert",
                "last_name": "Johnson",
                "email": "r.johnson@company.com", 
                "description": "Email format variation"
            },
            {
                "first_name": "Robert",
                "last_name": "Jonson",  # Typo
                "email": "robert.johnson@company.com",
                "description": "Last name typo"
            },
            {
                "first_name": "Rob",
                "last_name": "Johnson",
                "email": "robert.johnson@techsolutions.com",
                "description": "Name + email variation"
            }
        ]
        
        for i, variation in enumerate(variations, 1):
            self.log(f"\n--- Variation {i}: {variation['description']} ---", Colors.CYAN)
            
            # Create the variation contact
            var_contact = {k: v for k, v in variation.items() if k != 'description'}
            
            # Find duplicates before creating
            duplicates_result = self.find_duplicates(var_contact)
            
            if duplicates_result and duplicates_result.get('duplicates'):
                self.log("Found potential duplicates:", Colors.CYAN)
                for dup in duplicates_result['duplicates'][:3]:  # Show top 3
                    conf = dup.get('confidence', 'N/A')
                    self.log(f"  - {dup.get('name', 'Unknown')}: {conf}%", Colors.CYAN)

    def performance_test(self, num_contacts: int = 100):
        """Test performance with multiple contacts"""
        self.log_section(f"Performance Test ({num_contacts} contacts)")
        
        import random
        import string
        
        # Generate random contacts
        first_names = ["John", "Jane", "Mike", "Sarah", "David", "Lisa", "Tom", "Anna"]
        last_names = ["Smith", "Johnson", "Williams", "Brown", "Jones", "Garcia", "Miller", "Davis"]
        companies = ["Tech Corp", "Innovation Inc", "Digital Solutions", "Future Systems", "Global Tech"]
        
        contacts_created = 0
        start_time = time.time()
        
        for i in range(num_contacts):
            contact = {
                "first_name": random.choice(first_names),
                "last_name": random.choice(last_names),
                "email": f"test{i}@{random.choice(['company', 'example', 'test'])}.com",
                "company": random.choice(companies),
                "job_title": "Software Engineer"
            }
            
            if self.create_contact(contact):
                contacts_created += 1
            
            if (i + 1) % 20 == 0:
                elapsed = time.time() - start_time
                rate = contacts_created / elapsed
                self.log(f"Progress: {i+1}/{num_contacts} ({rate:.1f} contacts/sec)", Colors.YELLOW)
        
        total_time = time.time() - start_time
        self.log(f"✓ Created {contacts_created} contacts in {total_time:.2f}s", Colors.GREEN)
        
        # Test duplicate detection performance
        test_contact = {
            "first_name": "John",
            "last_name": "Smith",
            "email": "john.smith@newcompany.com"
        }
        
        start_time = time.time()
        duplicates_result = self.find_duplicates(test_contact)
        search_time = time.time() - start_time
        
        if duplicates_result:
            count = duplicates_result.get('count', 0)
            self.log(f"✓ Duplicate search completed in {search_time:.3f}s, found {count} duplicates", Colors.GREEN)

def main():
    import argparse
    
    parser = argparse.ArgumentParser(description='PersonalFlow Deduplication E2E Tests')
    parser.add_argument('--url', default='http://localhost:3001', help='Test server URL')
    parser.add_argument('--clear', action='store_true', help='Clear database before testing')
    parser.add_argument('--method', default='vector', choices=['vector', 'llm'], help='Deduplication method')
    parser.add_argument('--threshold', type=int, default=70, help='Similarity threshold')
    parser.add_argument('--test', choices=['basic', 'variations', 'performance', 'suite'], 
                        default='basic', help='Test type to run')
    parser.add_argument('--performance-count', type=int, default=100, 
                        help='Number of contacts for performance test')
    
    args = parser.parse_args()
    
    tester = PersonalFlowTester(args.url)
    
    # Check if server is running
    if not tester.check_server():
        sys.exit(1)
    
    try:
        if args.clear:
            tester.log_section("Clearing Database")
            tester.clear_database()
        
        if args.test == 'basic':
            # Basic functionality test
            tester.log_section("Basic Functionality Test")
            
            # List current contacts
            contacts = tester.list_contacts()
            
            # Create test contact
            test_contact = {
                "first_name": "Test",
                "last_name": "User",
                "email": "test.user@example.com",
                "company": "Example Corp"
            }
            tester.create_contact(test_contact)
            
            # Find duplicates
            search_contact = {
                "first_name": "Test",
                "last_name": "User", 
                "email": "test.user@newcompany.com"
            }
            tester.find_duplicates(search_contact, args.method, args.threshold)
            
        elif args.test == 'variations':
            tester.test_contact_variations()
            
        elif args.test == 'performance':
            tester.performance_test(args.performance_count)
            
        elif args.test == 'suite':
            tester.log_section("Running Full Test Suite")
            result = tester.run_test_suite(args.method, args.threshold)
            
            if result:
                # Print detailed results
                results = result.get('results', [])
                failed_tests = [r for r in results if not r.get('success')]
                
                if failed_tests:
                    tester.log(f"\nFailed Tests ({len(failed_tests)}):", Colors.RED)
                    for test in failed_tests:
                        tester.log(f"  - {test.get('name', 'Unknown')}", Colors.RED)
                        if test.get('error'):
                            tester.log(f"    Error: {test['error']}", Colors.YELLOW)
        
        tester.log("\n✓ Testing completed successfully!", Colors.GREEN)
        
    except KeyboardInterrupt:
        tester.log("\n⚠ Testing interrupted by user", Colors.YELLOW)
        sys.exit(1)
    except Exception as e:
        tester.log(f"\n✗ Testing failed: {e}", Colors.RED)
        sys.exit(1)

if __name__ == "__main__":
    main()