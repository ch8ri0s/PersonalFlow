# PersonalFlow CRM Ontology Implementation Guide (Continued)

## Step 5: Inference Rules (Continued)

```python
# reasoner.py (continued)
from owlready2 import *
from collections import defaultdict

class PersonalFlowReasoner:
    def __init__(self, ontology_path: str):
        self.onto = get_ontology(ontology_path).load()
        
    def materialize_inferences(self, graph):
        """Materialize inferred triples"""
        
        # Run reasoner
        with self.onto:
            sync_reasoner()
            
        # Extract inferred triples
        inferred = []
        
        # Current employer relationships
        for contact in self.onto.Contact.instances():
            for emp in contact.hasEmployment:
                if emp.isCurrent and emp.isPrimary:
                    inferred.append((contact, self.onto.currentEmployer, emp.employedBy))
                    
        # Colleague relationships
        companies = defaultdict(list)
        for emp in self.onto.Employment.instances():
            if emp.isCurrent:
                companies[emp.employedBy].append(emp.employmentOf)
                
        for company, employees in companies.items():
            for i, emp1 in enumerate(employees):
                for emp2 in employees[i+1:]:
                    inferred.append((emp1, self.onto.colleagueOf, emp2))
                    inferred.append((emp2, self.onto.colleagueOf, emp1))
                    
        return inferred

## Step 6: Performance Optimization

### Caching Layer

```python
# cache_service.py
import redis
import json
import hashlib
from datetime import timedelta
from typing import Any, Optional, Dict

class GraphCacheService:
    def __init__(self, redis_host='localhost', redis_port=6379):
        self.redis = redis.Redis(host=redis_host, port=redis_port, decode_responses=True)
        self.default_ttl = timedelta(hours=1)
        
    def cache_key(self, query_type: str, params: Dict) -> str:
        """Generate cache key from query type and parameters"""
        param_str = json.dumps(params, sort_keys=True)
        return f"pf:graph:{query_type}:{hashlib.md5(param_str.encode()).hexdigest()}"
        
    def get(self, query_type: str, params: Dict) -> Optional[Any]:
        """Get cached result"""
        key = self.cache_key(query_type, params)
        cached = self.redis.get(key)
        if cached:
            return json.loads(cached)
        return None
        
    def set(self, query_type: str, params: Dict, result: Any, ttl: Optional[timedelta] = None):
        """Cache query result"""
        key = self.cache_key(query_type, params)
        ttl = ttl or self.default_ttl
        self.redis.setex(key, ttl, json.dumps(result))
        
    def invalidate_entity(self, entity_type: str, entity_id: str):
        """Invalidate all cached queries related to an entity"""
        pattern = f"pf:graph:*:{entity_type}:{entity_id}*"
        for key in self.redis.scan_iter(match=pattern):
            self.redis.delete(key)
```

### Query Optimization

```python
# optimized_queries.py
from typing import List, Dict

class OptimizedQueryService(QueryService):
    def __init__(self, endpoint: str, cache: GraphCacheService):
        super().__init__(endpoint)
        self.cache = cache
        
    def find_contacts_at_company(self, company_id: str) -> List[Dict]:
        """Find contacts with caching"""
        # Check cache first
        cached = self.cache.get('contacts_at_company', {'company_id': company_id})
        if cached:
            return cached
            
        # Execute query
        result = super().find_contacts_at_company(company_id)
        
        # Cache result
        self.cache.set('contacts_at_company', {'company_id': company_id}, result)
        
        return result
        
    def batch_get_contacts(self, contact_ids: List[str]) -> Dict[str, Dict]:
        """Batch fetch multiple contacts"""
        # Build VALUES clause for SPARQL
        values = " ".join([f"(data:contact/{cid})" for cid in contact_ids])
        
        query = f"""
        PREFIX pf: <http://personalflow.com/ontology#>
        PREFIX data: <http://personalflow.com/data/>
        
        SELECT ?contact ?firstName ?lastName ?company ?position
        WHERE {{
            VALUES (?contact) {{ {values} }}
            ?contact pf:firstName ?firstName ;
                    pf:lastName ?lastName .
            OPTIONAL {{
                ?contact pf:hasEmployment ?emp .
                ?emp pf:isCurrent true ;
                     pf:isPrimary true ;
                     pf:employedBy ?company .
                OPTIONAL {{ ?emp pf:customTitle ?position }}
            }}
        }}
        """
        
        self.sparql.setQuery(query)
        results = self.sparql.query().convert()
        
        # Process into dictionary
        contacts = {}
        for result in results["results"]["bindings"]:
            contact_id = result['contact']['value'].split('/')[-1]
            contacts[contact_id] = {
                'id': contact_id,
                'firstName': result['firstName']['value'],
                'lastName': result['lastName']['value'],
                'company': result.get('company', {}).get('value'),
                'position': result.get('position', {}).get('value')
            }
            
        return contacts
```

## Step 7: Testing Strategy

### Unit Tests

```python
# test_ingestion.py
import unittest
from unittest.mock import Mock, patch
from rdflib import Literal, XSD
from ingestion_service import IngestionService

class TestIngestionService(unittest.TestCase):
    def setUp(self):
        self.mock_conn = Mock()
        self.mock_graph = Mock()
        self.service = IngestionService(":memory:", self.mock_graph)
        self.service.conn = self.mock_conn
        
    def test_add_contact(self):
        """Test contact addition to graph"""
        contact = {
            'id': '123',
            'first_name': 'John',
            'last_name': 'Doe',
            'display_name': 'John Doe',
            'bio': 'Test bio',
            'last_contacted': '2025-01-27T10:00:00',
            'created_at': '2025-01-01T10:00:00',
            'updated_at': '2025-01-27T10:00:00'
        }
        
        self.service._add_contact(contact)
        
        # Verify RDF triples were added
        self.mock_graph.add.assert_any_call(
            (self.service.DATA['contact/123'], 
             self.service.PF.firstName, 
             Literal('John', datatype=XSD.string))
        )
        
    def test_employment_relationships(self):
        """Test employment relationship creation"""
        employment = {
            'id': '456',
            'contact_id': '123',
            'company_id': '789',
            'position_id': '321',
            'custom_title': 'Senior Engineer',
            'start_date': '2020-01-01',
            'end_date': None,
            'is_current': True,
            'is_primary': True,
            'confidence_score': 0.95
        }
        
        self.service._add_employment(employment)
        
        # Verify bidirectional relationships
        emp_uri = self.service.DATA['employment/456']
        contact_uri = self.service.DATA['contact/123']
        company_uri = self.service.DATA['company/789']
        
        self.mock_graph.add.assert_any_call(
            (contact_uri, self.service.PF.hasEmployment, emp_uri)
        )
        self.mock_graph.add.assert_any_call(
            (company_uri, self.service.PF.employs, emp_uri)
        )
```

### Integration Tests

```python
# test_integration.py
import sqlite3
import tempfile
import unittest
from rdflib import Graph
from ingestion_service import IngestionService
from query_service import QueryService

class TestEndToEnd(unittest.TestCase):
    def setUp(self):
        # Create test database
        self.db = tempfile.NamedTemporaryFile(suffix='.db')
        self.conn = sqlite3.connect(self.db.name)
        self._create_schema()
        self._insert_test_data()
        
        # Create graph
        self.graph = Graph()
        self.graph.parse("personalflow-crm-ontology.ttl", format="turtle")
        
        # Initialize services
        self.ingestion = IngestionService(self.db.name, self.graph)
        self.query = QueryService(self.graph)
        
    def _create_schema(self):
        """Create test database schema"""
        self.conn.executescript("""
            CREATE TABLE contacts (
                id TEXT PRIMARY KEY,
                first_name TEXT NOT NULL,
                last_name TEXT NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );
            
            CREATE TABLE companies (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );
            
            CREATE TABLE employments (
                id TEXT PRIMARY KEY,
                contact_id TEXT NOT NULL,
                company_id TEXT NOT NULL,
                is_current BOOLEAN DEFAULT 0,
                is_primary BOOLEAN DEFAULT 0,
                start_date DATE NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );
        """)
        
    def _insert_test_data(self):
        """Insert test data"""
        self.conn.executescript("""
            INSERT INTO contacts (id, first_name, last_name) 
            VALUES ('c1', 'John', 'Doe'), ('c2', 'Jane', 'Smith');
            
            INSERT INTO companies (id, name) 
            VALUES ('comp1', 'TechCorp'), ('comp2', 'StartupInc');
            
            INSERT INTO employments (id, contact_id, company_id, is_current, is_primary, start_date)
            VALUES 
                ('e1', 'c1', 'comp1', 1, 1, '2020-01-01'),
                ('e2', 'c2', 'comp1', 1, 1, '2021-01-01');
        """)
        self.conn.commit()
        
    def test_full_sync_and_query(self):
        """Test full sync and query workflow"""
        # Sync data to graph
        self.ingestion.sync_all()
        
        # Query contacts at company
        contacts = self.query.find_contacts_at_company('comp1')
        
        self.assertEqual(len(contacts), 2)
        contact_names = [(c['firstName'], c['lastName']) for c in contacts]
        self.assertIn(('John', 'Doe'), contact_names)
        self.assertIn(('Jane', 'Smith'), contact_names)
```

## Step 8: Monitoring and Maintenance

### Health Check Service

```python
# health_check.py
import logging
from datetime import datetime, timedelta
from typing import Dict, List, Any

class GraphHealthCheck:
    def __init__(self, query_service: QueryService, ingestion_service: IngestionService):
        self.query = query_service
        self.ingestion = ingestion_service
        self.logger = logging.getLogger(__name__)
        
    def check_health(self) -> Dict[str, Any]:
        """Comprehensive health check"""
        health = {
            'status': 'healthy',
            'timestamp': datetime.now().isoformat(),
            'checks': {}
        }
        
        # Check SPARQL endpoint
        try:
            count = self.query.count_triples()
            health['checks']['sparql'] = {
                'status': 'up',
                'triple_count': count
            }
        except Exception as e:
            health['status'] = 'unhealthy'
            health['checks']['sparql'] = {
                'status': 'down',
                'error': str(e)
            }
            
        # Check sync status
        try:
            last_sync = self.ingestion.get_last_sync_time()
            sync_age = datetime.now() - last_sync
            
            health['checks']['sync'] = {
                'status': 'ok' if sync_age < timedelta(hours=1) else 'stale',
                'last_sync': last_sync.isoformat(),
                'age_minutes': int(sync_age.total_seconds() / 60)
            }
        except Exception as e:
            health['checks']['sync'] = {
                'status': 'error',
                'error': str(e)
            }
            
        return health
        
    def check_data_consistency(self) -> List[Dict]:
        """Check for data consistency issues"""
        issues = []
        
        # Check for orphaned employments
        orphan_query = """
        PREFIX pf: <http://personalflow.com/ontology#>
        
        SELECT ?employment
        WHERE {
            ?employment a pf:Employment .
            FILTER NOT EXISTS { ?employment pf:employmentOf ?contact }
        }
        """
        
        orphans = self.query.execute_query(orphan_query)
        if orphans:
            issues.append({
                'type': 'orphaned_employment',
                'severity': 'high',
                'count': len(orphans),
                'entities': [o['employment'] for o in orphans]
            })
            
        return issues
```

### Backup and Recovery

```python
# backup_service.py
import os
import gzip
import shutil
from datetime import datetime, timedelta

class GraphBackupService:
    def __init__(self, graph_store_path: str, backup_dir: str):
        self.graph_store_path = graph_store_path
        self.backup_dir = backup_dir
        os.makedirs(backup_dir, exist_ok=True)
        
    def backup(self) -> str:
        """Create compressed backup of graph store"""
        timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
        backup_name = f"personalflow_graph_{timestamp}.tar.gz"
        backup_path = os.path.join(self.backup_dir, backup_name)
        
        # Create tarball
        shutil.make_archive(
            backup_path.replace('.tar.gz', ''),
            'gztar',
            self.graph_store_path
        )
        
        return backup_path
        
    def restore(self, backup_path: str):
        """Restore graph from backup"""
        # Extract backup
        shutil.unpack_archive(backup_path, self.graph_store_path)
        
    def cleanup_old_backups(self, keep_days: int = 7):
        """Remove backups older than specified days"""
        cutoff = datetime.now() - timedelta(days=keep_days)
        
        for filename in os.listdir(self.backup_dir):
            if filename.startswith('personalflow_graph_'):
                filepath = os.path.join(self.backup_dir, filename)
                if datetime.fromtimestamp(os.path.getctime(filepath)) < cutoff:
                    os.remove(filepath)
```

## Deployment Checklist

### Development Environment
- [ ] Install Python dependencies
- [ ] Install Java for Jena (if using Fuseki)
- [ ] Load ontology file
- [ ] Configure database connections
- [ ] Run unit tests
- [ ] Run integration tests

### Production Setup
- [ ] Choose RDF store deployment (embedded vs server)
- [ ] Configure backup schedule
- [ ] Set up monitoring alerts
- [ ] Configure sync schedule
- [ ] Implement access control
- [ ] Set up SSL/TLS for SPARQL endpoint
- [ ] Configure logging and log rotation
- [ ] Performance tune database indexes
- [ ] Document operational procedures

### Maintenance Tasks
- [ ] Daily: Check health status
- [ ] Daily: Verify sync is running
- [ ] Weekly: Review consistency checks
- [ ] Weekly: Backup graph store
- [ ] Monthly: Clean old backups
- [ ] Monthly: Review performance metrics
- [ ] Quarterly: Update ontology if needed

## Conclusion

This implementation provides a complete knowledge graph layer for PersonalFlow CRM that:

1. **Preserves existing functionality** - SQLite remains the source of truth
2. **Enables advanced queries** - SPARQL provides powerful graph traversal
3. **Supports AI/ML** - RDF structure enables semantic reasoning
4. **Scales with growth** - Can move from embedded to server deployment
5. **Maintains data quality** - Validation and consistency checks
6. **Ensures reliability** - Backup, monitoring, and health checks

The ontology-based approach provides a solid foundation for future enhancements like:
- Semantic search
- Recommendation engines
- Network analysis
- Knowledge discovery
- Integration with external knowledge bases
