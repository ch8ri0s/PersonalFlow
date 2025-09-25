# PersonalFlow CRM SQL to Graph Ingestion Layer

## Overview

This document defines the mapping strategy for transforming relational SQL data into graph instances conforming to the PersonalFlow CRM ontology.

## Architecture

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│   SQLite DB     │────▶│ Ingestion Layer  │────▶│  Graph Store    │
│                 │     │                  │     │  (RDF/Triple)   │
└─────────────────┘     └──────────────────┘     └─────────────────┘
                               │
                               ▼
                        ┌──────────────────┐
                        │    Ontology      │
                        │   (OWL/Turtle)   │
                        └──────────────────┘
```

## Mapping Rules

### 1. URI Generation Strategy

All entities will have URIs following this pattern:
- Base namespace: `http://personalflow.com/data/`
- Contact: `http://personalflow.com/data/contact/{uuid}`
- Company: `http://personalflow.com/data/company/{uuid}`
- Employment: `http://personalflow.com/data/employment/{uuid}`
- Tag: `http://personalflow.com/data/tag/{uuid}`
- Note: `http://personalflow.com/data/note/{uuid}`

### 2. Core Entity Mappings

#### Contact → :Contact

```sparql
# SQL Source
SELECT id, first_name, last_name, display_name, bio, notes, last_contacted 
FROM contacts

# RDF Output Template
<http://personalflow.com/data/contact/{id}> a :Contact ;
    :firstName "{first_name}"^^xsd:string ;
    :lastName "{last_name}"^^xsd:string ;
    :displayName "{display_name}"^^xsd:string ;
    :bio "{bio}"^^xsd:string ;
    :lastContacted "{last_contacted}"^^xsd:dateTime ;
    :createdAt "{created_at}"^^xsd:dateTime .
```

#### Company → :Company

```sparql
# SQL Source
SELECT id, name, display_name, description, domain, industry, sector, 
       size_range, founded_year, is_active
FROM companies

# RDF Output Template
<http://personalflow.com/data/company/{id}> a :Company ;
    :companyName "{name}"^^xsd:string ;
    :displayName "{display_name}"^^xsd:string ;
    :domain "{domain}"^^xsd:string ;
    :industry "{industry}"^^xsd:string ;
    :sector "{sector}"^^xsd:string ;
    :employeeCount "{size_range}"^^xsd:string ;
    :foundedYear {founded_year} ;
    :isActive {is_active} .
```

### 3. Employment History Mapping

```sparql
# SQL Source
SELECT e.id, e.contact_id, e.company_id, e.position_id, 
       e.custom_title, e.department, e.start_date, e.end_date,
       e.is_current, e.is_primary, e.confidence_score,
       p.title as position_title
FROM employments e
LEFT JOIN positions p ON e.position_id = p.id

# RDF Output Template
<http://personalflow.com/data/employment/{id}> a :Employment ;
    :employmentOf <http://personalflow.com/data/contact/{contact_id}> ;
    :employedBy <http://personalflow.com/data/company/{company_id}> ;
    :hasPosition <http://personalflow.com/data/position/{position_id}> ;
    :customTitle "{custom_title}"^^xsd:string ;
    :department "{department}"^^xsd:string ;
    :startDate "{start_date}"^^xsd:date ;
    :endDate "{end_date}"^^xsd:date ;
    :isCurrent {is_current} ;
    :isPrimary {is_primary} ;
    :confidenceScore {confidence_score} .

# Inverse relationships
<http://personalflow.com/data/contact/{contact_id}> 
    :hasEmployment <http://personalflow.com/data/employment/{id}> .

<http://personalflow.com/data/company/{company_id}>
    :employs <http://personalflow.com/data/employment/{id}> .
```

### 4. Contact Methods Mapping

```sparql
# SQL Source
SELECT id, contact_id, method_type, subtype, value, is_primary, is_verified
FROM contact_methods

# RDF Output Template (Email Example)
<http://personalflow.com/data/contact-method/{id}> a :EmailAddress ;
    :methodType "email"^^xsd:string ;
    :methodValue "{value}"^^xsd:string ;
    :isVerified {is_verified} .

<http://personalflow.com/data/contact/{contact_id}>
    :hasContactMethod <http://personalflow.com/data/contact-method/{id}> .

# For primary email
<http://personalflow.com/data/contact/{contact_id}>
    :hasPrimaryEmail <http://personalflow.com/data/contact-method/{id}> .
```

### 5. Tags Mapping

```sparql
# SQL Source
SELECT ct.contact_id, ct.tag_id, ct.confidence_score, ct.source,
       t.name, t.category, t.color
FROM contact_tags ct
JOIN tags t ON ct.tag_id = t.id

# RDF Output Template
<http://personalflow.com/data/tag/{tag_id}> a :Tag ;
    :tagName "{name}"^^xsd:string ;
    :tagCategory "{category}"^^xsd:string ;
    :tagColor "{color}"^^xsd:string .

<http://personalflow.com/data/contact/{contact_id}>
    :hasTag <http://personalflow.com/data/tag/{tag_id}> .

# Tag application metadata (reification)
[] a rdf:Statement ;
   rdf:subject <http://personalflow.com/data/contact/{contact_id}> ;
   rdf:predicate :hasTag ;
   rdf:object <http://personalflow.com/data/tag/{tag_id}> ;
   :confidenceScore {confidence_score} ;
   :source "{source}"^^xsd:string .
```

### 6. Notes Mapping

```sparql
# SQL Source
SELECT id, entity_type, entity_id, title, content, ai_summary, 
       sentiment_score, is_pinned, created_by
FROM notes

# RDF Output Template
<http://personalflow.com/data/note/{id}> a :Note ;
    :noteTitle "{title}"^^xsd:string ;
    :noteContent "{content}"^^xsd:string ;
    :aiSummary "{ai_summary}"^^xsd:string ;
    :sentimentScore {sentiment_score} ;
    :isPinned {is_pinned} ;
    :noteCreatedBy <http://personalflow.com/data/user/{created_by}> .

# Link to entity (dynamic based on entity_type)
<http://personalflow.com/data/{entity_type}/{entity_id}>
    :hasNote <http://personalflow.com/data/note/{id}> .
```

### 7. Professional Relationships Mapping

```sparql
# SQL Source
SELECT id, from_contact_id, to_contact_id, relationship_type, 
       strength, context, is_active
FROM relationships

# RDF Output Template
<http://personalflow.com/data/relationship/{id}> a :Relationship ;
    :relationshipType "{relationship_type}"^^xsd:string ;
    :relationshipStrength "{strength}"^^xsd:string ;
    :relationshipContext "{context}"^^xsd:string .

<http://personalflow.com/data/contact/{from_contact_id}>
    :hasRelationship <http://personalflow.com/data/relationship/{id}> .

<http://personalflow.com/data/relationship/{id}>
    :relationshipWith <http://personalflow.com/data/contact/{to_contact_id}> .

# Direct relationship predicates (for specific types)
# If relationship_type = "reports_to"
<http://personalflow.com/data/contact/{from_contact_id}>
    :reportsTo <http://personalflow.com/data/contact/{to_contact_id}> .
```

## Ingestion Pipeline Implementation

### 1. Python Implementation Example

```python
from rdflib import Graph, Namespace, URIRef, Literal, RDF, XSD
import sqlite3
from datetime import datetime

# Namespaces
PF = Namespace("http://personalflow.com/ontology#")
DATA = Namespace("http://personalflow.com/data/")

class PersonalFlowIngestion:
    def __init__(self, db_path):
        self.conn = sqlite3.connect(db_path)
        self.graph = Graph()
        self.graph.bind("pf", PF)
        self.graph.bind("data", DATA)
        
    def ingest_contacts(self):
        cursor = self.conn.execute("""
            SELECT id, first_name, last_name, display_name, 
                   bio, notes, last_contacted, created_at
            FROM contacts
        """)
        
        for row in cursor:
            contact_uri = DATA[f"contact/{row[0]}"]
            self.graph.add((contact_uri, RDF.type, PF.Contact))
            self.graph.add((contact_uri, PF.firstName, Literal(row[1])))
            self.graph.add((contact_uri, PF.lastName, Literal(row[2])))
            
            if row[3]:  # display_name
                self.graph.add((contact_uri, PF.displayName, Literal(row[3])))
            if row[4]:  # bio
                self.graph.add((contact_uri, PF.bio, Literal(row[4])))
            if row[6]:  # last_contacted
                self.graph.add((contact_uri, PF.lastContacted, 
                              Literal(row[6], datatype=XSD.dateTime)))
                              
    def ingest_employment(self):
        cursor = self.conn.execute("""
            SELECT e.id, e.contact_id, e.company_id, e.position_id,
                   e.custom_title, e.department, e.start_date, e.end_date,
                   e.is_current, e.is_primary, e.confidence_score
            FROM employments e
        """)
        
        for row in cursor:
            emp_uri = DATA[f"employment/{row[0]}"]
            contact_uri = DATA[f"contact/{row[1]}"]
            company_uri = DATA[f"company/{row[2]}"]
            
            # Employment instance
            self.graph.add((emp_uri, RDF.type, PF.Employment))
            self.graph.add((emp_uri, PF.employmentOf, contact_uri))
            self.graph.add((emp_uri, PF.employedBy, company_uri))
            
            # Bidirectional links
            self.graph.add((contact_uri, PF.hasEmployment, emp_uri))
            self.graph.add((company_uri, PF.employs, emp_uri))
            
            # Properties
            if row[4]:  # custom_title
                self.graph.add((emp_uri, PF.customTitle, Literal(row[4])))
            if row[5]:  # department
                self.graph.add((emp_uri, PF.department, Literal(row[5])))
            if row[6]:  # start_date
                self.graph.add((emp_uri, PF.startDate, 
                              Literal(row[6], datatype=XSD.date)))
            if row[7]:  # end_date
                self.graph.add((emp_uri, PF.endDate, 
                              Literal(row[7], datatype=XSD.date)))
                              
            self.graph.add((emp_uri, PF.isCurrent, Literal(row[8], datatype=XSD.boolean)))
            self.graph.add((emp_uri, PF.isPrimary, Literal(row[9], datatype=XSD.boolean)))
            self.graph.add((emp_uri, PF.confidenceScore, 
                          Literal(row[10], datatype=XSD.decimal)))
    
    def export_graph(self, format='turtle'):
        return self.graph.serialize(format=format)
```

### 2. SPARQL Query Examples

```sparql
# Find all current employments for a contact
PREFIX pf: <http://personalflow.com/ontology#>
PREFIX data: <http://personalflow.com/data/>

SELECT ?company ?position ?title
WHERE {
    data:contact/123abc pf:hasEmployment ?employment .
    ?employment pf:employedBy ?company ;
                pf:isCurrent true ;
                pf:customTitle ?title .
    OPTIONAL { ?employment pf:hasPosition/pf:positionTitle ?position }
}

# Find all contacts at a specific company
SELECT ?contact ?firstName ?lastName ?title
WHERE {
    ?employment pf:employedBy data:company/456def ;
                pf:employmentOf ?contact ;
                pf:isCurrent true ;
                pf:customTitle ?title .
    ?contact pf:firstName ?firstName ;
             pf:lastName ?lastName .
}

# Find reporting relationships
SELECT ?subordinate ?manager
WHERE {
    ?subordinate pf:reportsTo ?manager .
    ?subordinate pf:firstName ?subName .
    ?manager pf:firstName ?mgrName .
}
```

## Data Quality Rules

### 1. Validation Rules
- All contacts must have firstName and lastName
- All employments must have both contact and company references
- Dates must be valid (end_date > start_date)
- Confidence scores must be between 0.0 and 1.0

### 2. Inference Rules
```sparql
# Infer current employer relationship
CONSTRUCT {
    ?contact pf:currentEmployer ?company
}
WHERE {
    ?contact pf:hasEmployment ?employment .
    ?employment pf:employedBy ?company ;
                pf:isCurrent true ;
                pf:isPrimary true .
}

# Infer colleague relationships
CONSTRUCT {
    ?contact1 pf:colleagueOf ?contact2
}
WHERE {
    ?contact1 pf:hasEmployment ?emp1 .
    ?contact2 pf:hasEmployment ?emp2 .
    ?emp1 pf:employedBy ?company ;
          pf:isCurrent true .
    ?emp2 pf:employedBy ?company ;
          pf:isCurrent true .
    FILTER (?contact1 != ?contact2)
}
```

## Performance Considerations

### 1. Batch Processing
- Process in batches of 1000 records
- Use bulk RDF loading for large datasets
- Implement incremental updates based on updated_at timestamps

### 2. Indexing Strategy
- Create indexes on URI patterns
- Use graph database with native RDF support
- Consider using Apache Jena TDB2 or RDF4J for persistence

### 3. Caching
- Cache frequently accessed triples
- Materialize inferred relationships
- Use named graphs for versioning

## Deployment Options

### 1. Embedded Mode
- Use RDFLib with SQLite backend
- Suitable for single-user desktop application
- Simple deployment, no external dependencies

### 2. Server Mode
- Deploy Apache Jena Fuseki or RDF4J Server
- RESTful SPARQL endpoint
- Suitable for multi-user scenarios

### 3. Hybrid Mode
- Local SQLite for transactional data
- Background sync to RDF store
- Best of both worlds approach

## Next Steps

1. **Implement Ingestion Pipeline**
   - Create Python/TypeScript ingestion service
   - Add error handling and logging
   - Implement incremental updates

2. **Set Up RDF Store**
   - Choose between embedded or server deployment
   - Configure indexes and caching
   - Set up SPARQL endpoint

3. **Create Query Layer**
   - Build SPARQL query templates
   - Implement query optimization
   - Add result caching

4. **Testing**
   - Unit tests for mappings
   - Integration tests with sample data
   - Performance benchmarks

5. **Production Deployment**
   - Set up monitoring and alerting
   - Configure backup and recovery
   - Implement access control
