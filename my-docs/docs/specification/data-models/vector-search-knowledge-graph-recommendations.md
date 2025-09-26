# PersonalFlow CRM: Vector Search & Knowledge Graph Enhancement Recommendations

## Executive Summary

After reviewing the current hybrid graph-relational architecture, I recommend enhancing PersonalFlow CRM with vector-based semantic search and advanced knowledge graph capabilities. The existing schema provides a solid foundation, but adding vector embeddings and graph analytics will unlock powerful AI-driven features for relationship intelligence.

## Current State Analysis

### Strengths
1. **Hybrid Architecture**: Already has graph tables (entities, relations, observations)
2. **Flexible Schema**: JSON properties allow easy extension
3. **AI-Ready**: Confidence scores and source tracking in place
4. **Strong Foundation**: SQLite with encryption and proper indexing

### Gaps to Address
1. **No Vector Storage**: Missing embedding columns for semantic search
2. **Limited Graph Analytics**: Basic traversal but no advanced algorithms
3. **No Semantic Layer**: Text search only, no concept understanding
4. **Missing ML Pipeline**: No infrastructure for embedding generation

## Recommended Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Application Layer                         │
├─────────────────────────────────────────────────────────────┤
│                    API Layer (GraphQL)                       │
├─────────────┬─────────────────┬─────────────────────────────┤
│   Vector    │    Knowledge    │     Traditional             │
│   Search    │    Graph        │     SQL Queries             │
│   Engine    │    Engine       │                             │
├─────────────┼─────────────────┼─────────────────────────────┤
│   FAISS/    │    RDF Store    │     SQLite                  │
│   Annoy     │    + SPARQL     │     Database                │
├─────────────┴─────────────────┴─────────────────────────────┤
│              Embedding Generation Pipeline                    │
│              (Local LLMs: Llama, Mistral)                   │
└─────────────────────────────────────────────────────────────┘
```

## Implementation Plan

### Phase 1: Add Vector Capabilities to SQLite

#### 1.1 Schema Extensions

```sql
-- Add embedding columns to existing tables
ALTER TABLE contacts ADD COLUMN embedding BLOB;  -- 768-dim vector
ALTER TABLE entities ADD COLUMN embedding BLOB;  -- 768-dim vector
ALTER TABLE notes ADD COLUMN embedding BLOB;     -- 768-dim vector

-- Create vector metadata table
CREATE TABLE vector_metadata (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  model_name TEXT NOT NULL,           -- 'sentence-transformers/all-MiniLM-L6-v2'
  model_version TEXT NOT NULL,        -- '1.0.0'
  dimension INTEGER NOT NULL,         -- 384, 768, etc.
  generated_at DATETIME,
  UNIQUE(entity_type, entity_id, model_name)
);

-- Create semantic similarity cache
CREATE TABLE similarity_cache (
  id TEXT PRIMARY KEY,
  entity1_type TEXT NOT NULL,
  entity1_id TEXT NOT NULL,
  entity2_type TEXT NOT NULL,
  entity2_id TEXT NOT NULL,
  similarity REAL NOT NULL,           -- Cosine similarity score
  calculated_at DATETIME,
  expires_at DATETIME,
  INDEX idx_similarity_lookup (entity1_type, entity1_id, similarity DESC)
);
```

#### 1.2 Vector Storage Options

Since SQLite doesn't have native vector types, I recommend:

**Option A: Hybrid SQLite + Vector Index (Recommended)**
```python
# vector_store.py
import faiss
import numpy as np
import pickle
from typing import List, Dict, Tuple

class PersonalFlowVectorStore:
    def __init__(self, dimension: int = 768):
        self.dimension = dimension
        self.index = faiss.IndexFlatIP(dimension)  # Inner product for cosine similarity
        self.id_map = {}  # Maps index position to entity ID
        self.reverse_map = {}  # Maps entity ID to index position
        
    def add_embeddings(self, entity_ids: List[str], embeddings: np.ndarray):
        """Add embeddings to the index"""
        # Normalize for cosine similarity
        faiss.normalize_L2(embeddings)
        
        start_idx = len(self.id_map)
        self.index.add(embeddings)
        
        for i, entity_id in enumerate(entity_ids):
            idx = start_idx + i
            self.id_map[idx] = entity_id
            self.reverse_map[entity_id] = idx
            
    def search(self, query_embedding: np.ndarray, k: int = 10) -> List[Tuple[str, float]]:
        """Search for similar entities"""
        faiss.normalize_L2(query_embedding.reshape(1, -1))
        distances, indices = self.index.search(query_embedding.reshape(1, -1), k)
        
        results = []
        for idx, distance in zip(indices[0], distances[0]):
            if idx in self.id_map:
                results.append((self.id_map[idx], float(distance)))
                
        return results
        
    def save(self, path: str):
        """Persist index to disk"""
        with open(path, 'wb') as f:
            pickle.dump({
                'index': faiss.serialize_index(self.index),
                'id_map': self.id_map,
                'reverse_map': self.reverse_map,
                'dimension': self.dimension
            }, f)
            
    def load(self, path: str):
        """Load index from disk"""
        with open(path, 'rb') as f:
            data = pickle.load(f)
            self.index = faiss.deserialize_index(data['index'])
            self.id_map = data['id_map']
            self.reverse_map = data['reverse_map']
            self.dimension = data['dimension']
```

**Option B: SQLite with Custom Functions**
```python
# sqlite_vector_extension.py
import sqlite3
import numpy as np
import json

def cosine_similarity(vec1_blob, vec2_blob):
    """Calculate cosine similarity between two vectors"""
    vec1 = np.frombuffer(vec1_blob, dtype=np.float32)
    vec2 = np.frombuffer(vec2_blob, dtype=np.float32)
    
    dot_product = np.dot(vec1, vec2)
    norm1 = np.linalg.norm(vec1)
    norm2 = np.linalg.norm(vec2)
    
    return float(dot_product / (norm1 * norm2))

def register_vector_functions(conn):
    """Register vector functions with SQLite"""
    conn.create_function("cosine_similarity", 2, cosine_similarity)
    
# Usage in queries
# SELECT id, cosine_similarity(embedding, ?) as similarity 
# FROM contacts 
# WHERE embedding IS NOT NULL
# ORDER BY similarity DESC 
# LIMIT 10
```

### Phase 2: Embedding Generation Pipeline

#### 2.1 Local Embedding Models

```python
# embedding_service.py
from sentence_transformers import SentenceTransformer
from typing import List, Dict, Optional
import numpy as np

class EmbeddingService:
    def __init__(self, model_name: str = "all-MiniLM-L6-v2"):
        self.model = SentenceTransformer(model_name)
        self.dimension = self.model.get_sentence_embedding_dimension()
        
    def generate_contact_embedding(self, contact: Dict) -> np.ndarray:
        """Generate embedding for a contact"""
        # Combine relevant fields
        text_parts = []
        
        if contact.get('first_name') and contact.get('last_name'):
            text_parts.append(f"{contact['first_name']} {contact['last_name']}")
            
        if contact.get('bio'):
            text_parts.append(contact['bio'])
            
        if contact.get('notes'):
            text_parts.append(contact['notes'])
            
        if contact.get('company_name'):
            text_parts.append(f"Works at {contact['company_name']}")
            
        if contact.get('position'):
            text_parts.append(f"Position: {contact['position']}")
            
        if contact.get('tags'):
            text_parts.append(f"Tags: {', '.join(contact['tags'])}")
            
        combined_text = " | ".join(text_parts)
        return self.model.encode(combined_text)
        
    def generate_note_embedding(self, note: Dict) -> np.ndarray:
        """Generate embedding for a note"""
        text = note.get('content', '')
        if note.get('ai_summary'):
            text = f"{note['ai_summary']} | {text}"
            
        return self.model.encode(text)
        
    def generate_entity_embedding(self, entity: Dict) -> np.ndarray:
        """Generate embedding for a generic entity"""
        text_parts = [entity.get('name', '')]
        
        if entity.get('description'):
            text_parts.append(entity['description'])
            
        if entity.get('properties'):
            # Extract key properties
            props = entity['properties']
            if isinstance(props, dict):
                for key, value in props.items():
                    if key in ['industry', 'sector', 'role', 'skills']:
                        text_parts.append(f"{key}: {value}")
                        
        combined_text = " | ".join(text_parts)
        return self.model.encode(combined_text)
```

#### 2.2 Batch Processing Pipeline

```python
# embedding_pipeline.py
import sqlite3
import numpy as np
from datetime import datetime
from typing import Optional, List
import logging

class EmbeddingPipeline:
    def __init__(self, db_path: str, vector_store: PersonalFlowVectorStore, 
                 embedding_service: EmbeddingService):
        self.conn = sqlite3.connect(db_path)
        self.vector_store = vector_store
        self.embedding_service = embedding_service
        self.logger = logging.getLogger(__name__)
        
    def process_all_contacts(self, batch_size: int = 100):
        """Generate embeddings for all contacts"""
        cursor = self.conn.execute("""
            SELECT c.id, c.first_name, c.last_name, c.bio, c.notes,
                   e.name as company_name,
                   JSON_EXTRACT(r.properties, '$.role') as position
            FROM contacts c
            LEFT JOIN relations r ON c.id = r.from_entity_id 
                AND r.type = 'employment' 
                AND JSON_EXTRACT(r.properties, '$.is_primary') = 1
            LEFT JOIN entities e ON r.to_entity_id = e.id
            WHERE c.embedding IS NULL
        """)
        
        batch = []
        entity_ids = []
        
        for row in cursor:
            contact = dict(row)
            embedding = self.embedding_service.generate_contact_embedding(contact)
            
            batch.append(embedding)
            entity_ids.append(contact['id'])
            
            if len(batch) >= batch_size:
                self._save_embeddings('contacts', entity_ids, batch)
                batch = []
                entity_ids = []
                
        if batch:
            self._save_embeddings('contacts', entity_ids, batch)
            
    def _save_embeddings(self, entity_type: str, entity_ids: List[str], 
                        embeddings: List[np.ndarray]):
        """Save embeddings to SQLite and vector index"""
        embeddings_array = np.vstack(embeddings)
        
        # Add to vector index
        self.vector_store.add_embeddings(entity_ids, embeddings_array)
        
        # Save to SQLite
        for entity_id, embedding in zip(entity_ids, embeddings):
            self.conn.execute(f"""
                UPDATE {entity_type} 
                SET embedding = ? 
                WHERE id = ?
            """, (embedding.tobytes(), entity_id))
            
            # Save metadata
            self.conn.execute("""
                INSERT OR REPLACE INTO vector_metadata 
                (id, entity_type, entity_id, model_name, model_version, dimension, generated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            """, (
                f"{entity_type}_{entity_id}_embedding",
                entity_type,
                entity_id,
                self.embedding_service.model.get_name(),
                "1.0.0",
                self.embedding_service.dimension,
                datetime.now()
            ))
            
        self.conn.commit()
```

### Phase 3: Semantic Search Implementation

#### 3.1 Search Service

```python
# semantic_search.py
from typing import List, Dict, Optional, Tuple
import sqlite3
import numpy as np

class SemanticSearchService:
    def __init__(self, db_path: str, vector_store: PersonalFlowVectorStore,
                 embedding_service: EmbeddingService):
        self.conn = sqlite3.connect(db_path)
        self.vector_store = vector_store
        self.embedding_service = embedding_service
        
    def search_contacts(self, query: str, k: int = 10, 
                       filters: Optional[Dict] = None) -> List[Dict]:
        """Search contacts using semantic similarity"""
        # Generate query embedding
        query_embedding = self.embedding_service.model.encode(query)
        
        # Search in vector index
        similar_ids = self.vector_store.search(query_embedding, k * 2)  # Get more for filtering
        
        if not similar_ids:
            return []
            
        # Build SQL query with filters
        id_list = ",".join([f"'{id}'" for id, _ in similar_ids])
        
        query_sql = f"""
            SELECT c.*, 
                   e.name as company_name,
                   JSON_EXTRACT(r.properties, '$.role') as position
            FROM contacts c
            LEFT JOIN relations r ON c.id = r.from_entity_id 
                AND r.type = 'employment' 
                AND JSON_EXTRACT(r.properties, '$.is_primary') = 1
            LEFT JOIN entities e ON r.to_entity_id = e.id
            WHERE c.id IN ({id_list})
        """
        
        # Apply additional filters
        if filters:
            if filters.get('company'):
                query_sql += f" AND e.name LIKE '%{filters['company']}%'"
            if filters.get('has_email'):
                query_sql += """ AND EXISTS (
                    SELECT 1 FROM contact_methods cm 
                    WHERE cm.contact_id = c.id AND cm.method_type = 'email'
                )"""
                
        cursor = self.conn.execute(query_sql)
        results = []
        
        # Maintain order from vector search
        id_to_similarity = {id: score for id, score in similar_ids}
        
        for row in cursor:
            contact = dict(row)
            contact['similarity_score'] = id_to_similarity.get(contact['id'], 0)
            results.append(contact)
            
        # Sort by similarity and limit
        results.sort(key=lambda x: x['similarity_score'], reverse=True)
        return results[:k]
        
    def find_similar_contacts(self, contact_id: str, k: int = 5) -> List[Dict]:
        """Find contacts similar to a given contact"""
        # Get the contact's embedding
        cursor = self.conn.execute(
            "SELECT embedding FROM contacts WHERE id = ?", (contact_id,)
        )
        row = cursor.fetchone()
        
        if not row or not row[0]:
            return []
            
        embedding = np.frombuffer(row[0], dtype=np.float32)
        
        # Search for similar
        similar_ids = self.vector_store.search(embedding, k + 1)  # +1 to exclude self
        
        # Filter out the original contact
        similar_ids = [(id, score) for id, score in similar_ids if id != contact_id]
        
        return self._fetch_contacts_by_ids(similar_ids[:k])
        
    def search_by_skills(self, skills: List[str], k: int = 10) -> List[Dict]:
        """Search contacts by skills using semantic understanding"""
        # Create skill-focused query
        skill_query = f"Expert in {', '.join(skills)}. Skilled in {' and '.join(skills)}."
        
        return self.search_contacts(skill_query, k)
        
    def search_notes_semantically(self, query: str, 
                                 entity_filter: Optional[Tuple[str, str]] = None,
                                 k: int = 20) -> List[Dict]:
        """Search notes using semantic similarity"""
        query_embedding = self.embedding_service.model.encode(query)
        
        # For notes, we might store embeddings separately
        cursor = self.conn.execute("""
            SELECT n.*, n.embedding
            FROM notes n
            WHERE n.embedding IS NOT NULL
        """)
        
        results = []
        for row in cursor:
            note = dict(row)
            if note['embedding']:
                note_embedding = np.frombuffer(note['embedding'], dtype=np.float32)
                similarity = self._cosine_similarity(query_embedding, note_embedding)
                note['similarity_score'] = similarity
                results.append(note)
                
        # Sort by similarity
        results.sort(key=lambda x: x['similarity_score'], reverse=True)
        
        # Apply entity filter if provided
        if entity_filter:
            entity_type, entity_id = entity_filter
            results = [n for n in results 
                      if n['entity_type'] == entity_type and n['entity_id'] == entity_id]
                      
        return results[:k]
        
    def _cosine_similarity(self, vec1: np.ndarray, vec2: np.ndarray) -> float:
        """Calculate cosine similarity between two vectors"""
        return float(np.dot(vec1, vec2) / (np.linalg.norm(vec1) * np.linalg.norm(vec2)))
```

### Phase 4: Knowledge Graph Enhancements

#### 4.1 Graph Analytics Engine

```python
# graph_analytics.py
import networkx as nx
import sqlite3
from typing import Dict, List, Tuple, Optional
from collections import defaultdict

class GraphAnalyticsEngine:
    def __init__(self, db_path: str):
        self.conn = sqlite3.connect(db_path)
        self.graph = None
        self._build_graph()
        
    def _build_graph(self):
        """Build NetworkX graph from database"""
        self.graph = nx.DiGraph()
        
        # Add nodes from entities
        cursor = self.conn.execute("SELECT id, type, name, properties FROM entities")
        for row in cursor:
            self.graph.add_node(row['id'], 
                              type=row['type'], 
                              name=row['name'],
                              properties=json.loads(row['properties'] or '{}'))
                              
        # Add edges from relations
        cursor = self.conn.execute("""
            SELECT from_entity_id, to_entity_id, type, properties, confidence 
            FROM relations
        """)
        for row in cursor:
            self.graph.add_edge(row['from_entity_id'], 
                              row['to_entity_id'],
                              type=row['type'],
                              properties=json.loads(row['properties'] or '{}'),
                              confidence=row['confidence'])
                              
    def find_shortest_path(self, from_id: str, to_id: str) -> Optional[List[str]]:
        """Find shortest path between two entities"""
        try:
            return nx.shortest_path(self.graph, from_id, to_id)
        except nx.NetworkXNoPath:
            return None
            
    def calculate_centrality(self, entity_type: Optional[str] = None) -> Dict[str, float]:
        """Calculate betweenness centrality for entities"""
        if entity_type:
            # Filter nodes by type
            nodes = [n for n, d in self.graph.nodes(data=True) 
                    if d.get('type') == entity_type]
            subgraph = self.graph.subgraph(nodes)
            return nx.betweenness_centrality(subgraph)
        else:
            return nx.betweenness_centrality(self.graph)
            
    def find_communities(self) -> List[List[str]]:
        """Detect communities in the graph"""
        # Convert to undirected for community detection
        undirected = self.graph.to_undirected()
        communities = nx.community.louvain_communities(undirected)
        return [list(community) for community in communities]
        
    def get_influence_score(self, entity_id: str) -> float:
        """Calculate influence score based on graph position"""
        # PageRank-based influence
        pagerank = nx.pagerank(self.graph)
        
        # Degree centrality
        in_degree = self.graph.in_degree(entity_id)
        out_degree = self.graph.out_degree(entity_id)
        
        # Combine metrics
        influence = (pagerank.get(entity_id, 0) * 0.5 + 
                    (in_degree / (self.graph.number_of_nodes() + 1)) * 0.3 +
                    (out_degree / (self.graph.number_of_nodes() + 1)) * 0.2)
                    
        return influence
        
    def find_key_connectors(self, limit: int = 10) -> List[Tuple[str, float]]:
        """Find entities that connect different parts of the network"""
        centrality = self.calculate_centrality()
        sorted_entities = sorted(centrality.items(), key=lambda x: x[1], reverse=True)
        
        results = []
        for entity_id, score in sorted_entities[:limit]:
            node_data = self.graph.nodes[entity_id]
            results.append({
                'id': entity_id,
                'name': node_data.get('name'),
                'type': node_data.get('type'),
                'centrality_score': score
            })
            
        return results
```

#### 4.2 Relationship Inference Engine

```python
# relationship_inference.py
from typing import List, Dict, Tuple
import sqlite3
from datetime import datetime, timedelta

class RelationshipInferenceEngine:
    def __init__(self, db_path: str, graph_analytics: GraphAnalyticsEngine):
        self.conn = sqlite3.connect(db_path)
        self.graph_analytics = graph_analytics
        
    def infer_colleague_relationships(self, confidence_threshold: float = 0.7):
        """Infer colleague relationships from shared employment"""
        cursor = self.conn.execute("""
            SELECT DISTINCT 
                r1.from_entity_id as contact1_id,
                r2.from_entity_id as contact2_id,
                r1.to_entity_id as company_id,
                e.name as company_name
            FROM relations r1
            JOIN relations r2 ON r1.to_entity_id = r2.to_entity_id
            JOIN entities e ON r1.to_entity_id = e.id
            WHERE r1.type = 'employment' 
                AND r2.type = 'employment'
                AND r1.from_entity_id < r2.from_entity_id
                AND JSON_EXTRACT(r1.properties, '$.is_primary') = 1
                AND JSON_EXTRACT(r2.properties, '$.is_primary') = 1
                AND NOT EXISTS (
                    SELECT 1 FROM relations r3
                    WHERE r3.from_entity_id = r1.from_entity_id
                        AND r3.to_entity_id = r2.from_entity_id
                        AND r3.type = 'colleague'
                )
        """)
        
        inferred = []
        for row in cursor:
            # Calculate confidence based on additional signals
            confidence = self._calculate_colleague_confidence(
                row['contact1_id'], 
                row['contact2_id'],
                row['company_id']
            )
            
            if confidence >= confidence_threshold:
                inferred.append({
                    'from_entity_id': row['contact1_id'],
                    'to_entity_id': row['contact2_id'],
                    'type': 'colleague',
                    'confidence': confidence,
                    'properties': {
                        'company_id': row['company_id'],
                        'company_name': row['company_name'],
                        'inferred': True,
                        'inferred_at': datetime.now().isoformat()
                    }
                })
                
        return inferred
        
    def infer_expertise_from_network(self, contact_id: str) -> List[Dict]:
        """Infer expertise based on network connections"""
        # Get direct connections
        cursor = self.conn.execute("""
            SELECT DISTINCT 
                e.id, e.name, e.properties,
                r.type as relationship_type
            FROM relations r
            JOIN entities e ON r.to_entity_id = e.id
            WHERE r.from_entity_id = ?
                AND e.type IN ('Skill', 'Technology', 'Domain')
        """, (contact_id,))
        
        direct_expertise = {row['id']: row for row in cursor}
        
        # Analyze network for indirect expertise
        # If connected to many people with certain expertise, likely has it too
        cursor = self.conn.execute("""
            SELECT 
                e2.id, e2.name, 
                COUNT(DISTINCT c.from_entity_id) as connection_count
            FROM relations c
            JOIN relations r1 ON c.to_entity_id = r1.from_entity_id
            JOIN relations r2 ON r1.to_entity_id = r2.to_entity_id
            JOIN entities e2 ON r2.to_entity_id = e2.id
            WHERE c.from_entity_id = ?
                AND c.type IN ('colleague', 'reports_to', 'manages')
                AND r2.type = 'has_expertise'
                AND e2.type IN ('Skill', 'Technology', 'Domain')
                AND e2.id NOT IN (SELECT to_entity_id FROM relations WHERE from_entity_id = ?)
            GROUP BY e2.id, e2.name
            HAVING connection_count >= 3
        """, (contact_id, contact_id))
        
        inferred_expertise = []
        for row in cursor:
            confidence = min(0.9, row['connection_count'] * 0.15)
            inferred_expertise.append({
                'expertise_id': row['id'],
                'expertise_name': row['name'],
                'confidence': confidence,
                'evidence': f"Connected to {row['connection_count']} people with this expertise"
            })
            
        return inferred_expertise
```

### Phase 5: Integration Layer

#### 5.1 Unified Query Interface

```python
# unified_search.py
from typing import List, Dict, Optional, Union
from dataclasses import dataclass
from enum import Enum

class SearchMode(Enum):
    TRADITIONAL = "traditional"
    SEMANTIC = "semantic"
    HYBRID = "hybrid"

@dataclass
class SearchQuery:
    query: str
    mode: SearchMode = SearchMode.HYBRID
    entity_types: List[str] = None
    filters: Dict = None
    limit: int = 20
    include_graph_context: bool = True

class UnifiedSearchService:
    def __init__(self, 
                 db_path: str,
                 semantic_search: SemanticSearchService,
                 graph_analytics: GraphAnalyticsEngine):
        self.conn = sqlite3.connect(db_path)
        self.semantic_search = semantic_search
        self.graph_analytics = graph_analytics
        
    def search(self, search_query: SearchQuery) -> Dict[str, List[Dict]]:
        """Unified search across all entity types"""
        results = {
            'contacts': [],
            'companies': [],
            'notes': [],
            'insights': []
        }
        
        if search_query.mode in [SearchMode.TRADITIONAL, SearchMode.HYBRID]:
            # Traditional SQL search
            trad_results = self._traditional_search(search_query)
            for key in results:
                results[key].extend(trad_results.get(key, []))
                
        if search_query.mode in [SearchMode.SEMANTIC, SearchMode.HYBRID]:
            # Semantic search
            sem_results = self._semantic_search(search_query)
            for key in results:
                results[key].extend(sem_results.get(key, []))
                
        # Deduplicate and rank
        results = self._deduplicate_and_rank(results, search_query)
        
        # Add graph context if requested
        if search_query.include_graph_context:
            results = self._enrich_with_graph_context(results)
            
        return results
        
    def _traditional_search(self, search_query: SearchQuery) -> Dict[str, List[Dict]]:
        """Traditional keyword-based search"""
        results = {}
        query_lower = search_query.query.lower()
        
        # Search contacts
        if not search_query.entity_types or 'contact' in search_query.entity_types:
            cursor = self.conn.execute("""
                SELECT c.*, e.name as company_name
                FROM contacts c
                LEFT JOIN relations r ON c.id = r.from_entity_id 
                    AND r.type = 'employment' 
                    AND JSON_EXTRACT(r.properties, '$.is_primary') = 1
                LEFT JOIN entities e ON r.to_entity_id = e.id
                WHERE LOWER(c.first_name || ' ' || c.last_name) LIKE ?
                    OR LOWER(c.notes) LIKE ?
                LIMIT ?
            """, (f'%{query_lower}%', f'%{query_lower}%', search_query.limit))
            
            results['contacts'] = [dict(row) for row in cursor]
            
        return results
        
    def _semantic_search(self, search_query: SearchQuery) -> Dict[str, List[Dict]]:
        """Semantic similarity search"""
        results = {}
        
        # Search contacts semantically
        if not search_query.entity_types or 'contact' in search_query.entity_types:
            results['contacts'] = self.semantic_search.search_contacts(
                search_query.query, 
                search_query.limit,
                search_query.filters
            )
            
        # Search notes semantically
        if not search_query.entity_types or 'note' in search_query.entity_types:
            results['notes'] = self.semantic_search.search_notes_semantically(
                search_query.query,
                k=search_query.limit
            )
            
        return results
        
    def _enrich_with_graph_context(self, results: Dict) -> Dict:
        """Add graph-based insights to search results"""
        # For each contact in results, add influence score
        for contact in results.get('contacts', []):
            contact['influence_score'] = self.graph_analytics.get_influence_score(
                contact['id']
            )
            
        # Add relationship insights
        if results.get('contacts'):
            contact_ids = [c['id'] for c in results['contacts'][:5]]  # Top 5
            
            # Find connections between search results
            connections = []
            for i, id1 in enumerate(contact_ids):
                for id2 in contact_ids[i+1:]:
                    path = self.graph_analytics.find_shortest_path(id1, id2)
                    if path and len(path) <= 3:  # Close connections
                        connections.append({
                            'from': id1,
                            'to': id2,
                            'path_length': len(path) - 1,
                            'path': path
                        })
                        
            if connections:
                results['insights'].append({
                    'type': 'network_connections',
                    'title': 'Connections Found',
                    'data': connections
                })
                
        return results
```

### Phase 6: Performance Optimization

#### 6.1 Caching Strategy

```python
# vector_cache.py
import time
from functools import lru_cache
from typing import Dict, List, Tuple
import hashlib

class VectorSearchCache:
    def __init__(self, ttl_seconds: int = 3600):
        self.cache = {}
        self.ttl = ttl_seconds
        
    def _cache_key(self, query: str, k: int, filters: Optional[Dict]) -> str:
        """Generate cache key"""
        filter_str = json.dumps(filters, sort_keys=True) if filters else ""
        key = f"{query}:{k}:{filter_str}"
        return hashlib.md5(key.encode()).hexdigest()
        
    def get(self, query: str, k: int, filters: Optional[Dict]) -> Optional[List[Dict]]:
        """Get from cache if not expired"""
        key = self._cache_key(query, k, filters)
        
        if key in self.cache:
            result, timestamp = self.cache[key]
            if time.time() - timestamp < self.ttl:
                return result
            else:
                del self.cache[key]
                
        return None
        
    def set(self, query: str, k: int, filters: Optional[Dict], results: List[Dict]):
        """Cache results"""
        key = self._cache_key(query, k, filters)
        self.cache[key] = (results, time.time())
        
    def invalidate_entity(self, entity_id: str):
        """Invalidate cache entries containing an entity"""
        # In production, maintain reverse index for efficient invalidation
        keys_to_delete = []
        for key, (results, _) in self.cache.items():
            for result in results:
                if result.get('id') == entity_id:
                    keys_to_delete.append(key)
                    break
                    
        for key in keys_to_delete:
            del self.cache[key]
```

#### 6.2 Batch Operations

```python
# batch_operations.py
class BatchEmbeddingUpdater:
    def __init__(self, db_path: str, embedding_service: EmbeddingService):
        self.conn = sqlite3.connect(db_path)
        self.embedding_service = embedding_service
        
    def update_changed_entities(self, since: datetime, batch_size: int = 100):
        """Update embeddings for entities changed since timestamp"""
        entity_types = ['contacts', 'entities', 'notes']
        
        for entity_type in entity_types:
            cursor = self.conn.execute(f"""
                SELECT * FROM {entity_type}
                WHERE updated_at > ?
                    AND (embedding IS NULL 
                         OR updated_at > (
                            SELECT generated_at 
                            FROM vector_metadata 
                            WHERE entity_type = ? AND entity_id = {entity_type}.id
                         ))
                ORDER BY updated_at
            """, (since, entity_type))
            
            batch = []
            for row in cursor:
                batch.append(dict(row))
                
                if len(batch) >= batch_size:
                    self._process_batch(entity_type, batch)
                    batch = []
                    
            if batch:
                self._process_batch(entity_type, batch)
```

## Implementation Roadmap

### Month 1: Foundation
- [ ] Add embedding columns to schema
- [ ] Set up vector index (FAISS)
- [ ] Implement embedding generation pipeline
- [ ] Basic semantic search for contacts

### Month 2: Search Enhancement
- [ ] Semantic search for notes and entities
- [ ] Hybrid search implementation
- [ ] Search results ranking
- [ ] Performance optimization

### Month 3: Knowledge Graph
- [ ] Graph analytics engine
- [ ] Relationship inference
- [ ] Network influence scoring
- [ ] Community detection

### Month 4: Integration & Polish
- [ ] Unified search interface
- [ ] GraphQL API layer
- [ ] Performance monitoring
- [ ] Documentation and training

## Expected Benefits

### Immediate Benefits
1. **Natural Language Search**: Find "engineers who worked at Google"
2. **Similar Contact Discovery**: Find people similar to your best clients
3. **Intelligent Suggestions**: AI-powered relationship recommendations
4. **Context-Aware Search**: Understanding concepts, not just keywords

### Long-term Benefits
1. **Relationship Intelligence**: Understand hidden connections
2. **Expertise Mapping**: Automatically identify skills and expertise
3. **Network Analysis**: Find key connectors and influencers
4. **Predictive Insights**: Anticipate relationship opportunities

## Performance Considerations

### Storage Impact
- ~3KB per embedding (768 dimensions × 4 bytes)
- For 10,000 contacts: ~30MB additional storage
- Vector index: ~50MB for 10,000 entities

### Query Performance
- Semantic search: &lt;100ms for 10k entities
- Graph traversal: &lt;50ms for 3-hop queries
- Hybrid search: &lt;200ms combined

### Scalability
- FAISS scales to millions of vectors
- SQLite handles up to 100k entities well
- Consider PostgreSQL + pgvector for >100k entities

## Conclusion

The proposed enhancements will transform PersonalFlow from a traditional CRM into an AI-powered relationship intelligence platform. The combination of vector-based semantic search and advanced knowledge graph capabilities will provide users with unprecedented insights into their professional networks.

The implementation is designed to be incremental, allowing you to realize value quickly while building toward a comprehensive solution. The hybrid architecture preserves all existing functionality while adding powerful new capabilities that will differentiate PersonalFlow in the market.
