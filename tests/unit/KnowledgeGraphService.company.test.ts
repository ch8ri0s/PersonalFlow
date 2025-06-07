import { jest } from '@jest/globals';
import path from 'path';
import fs from 'fs';
import os from 'os';
import crypto from 'crypto';
import DatabaseService from '../src/services/DatabaseService';
import KnowledgeGraphService from '../src/services/KnowledgeGraphService';
import ContactService from '../src/services/ContactService';
import type { Entity, Observation, EntityRelation } from '../src/types/knowledgeGraph';
import type { Contact } from '../src/types/database';

// Mock the Electron app object
jest.mock('electron', () => ({
  app: {
    getPath: jest.fn().mockReturnValue('/tmp/test'),
  },
}));

describe('KnowledgeGraphService Company System Tests', () => {
  let dbService: DatabaseService;
  let kgService: KnowledgeGraphService;
  let contactService: ContactService;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'personalflow-company-system-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const encryptionKeyPath = path.join(tmpDir, 'encryption.key');
  const TEST_USER_ID = crypto.randomUUID();

  // Comprehensive real company test data
  const TEST_COMPANIES = [
    {
      name: 'Nestlé S.A.',
      industry: 'Food & Beverages',
      sector: 'Consumer Staples',
      headquarters: 'Vevey, Switzerland',
      founded: '1866',
      employees: '273000',
      revenue: '$94.4B',
      market_cap: '$330B',
      revenue_growth: '7.4%',
      net_income: '$13.2B',
      profit_margin: '14.0%',
      description: 'World\'s largest food and beverage company',
      website: 'https://www.nestle.com',
      stock_symbol: 'NESN',
      exchange: 'SIX Swiss Exchange',
      fiscal_year_end: 'December',
      currency: 'CHF',
      ceo: 'Mark Schneider',
      chairman: 'Paul Bulcke',
      cfo: 'François-Xavier Roger',
      key_brands: ['KitKat', 'Nescafé', 'Maggi', 'Smarties', 'Cheerios', 'Häagen-Dazs'],
      key_products: ['Coffee', 'Water', 'Dairy', 'Nutrition', 'Pet Care', 'Confectionery'],
      major_acquisitions: ['Aimmune Therapeutics (2020)', 'Freshly (2020)', 'Core Power (2019)'],
      competitors: ['Unilever', 'PepsiCo', 'Coca-Cola', 'Danone', 'General Mills'],
      geographic_presence: ['Europe', 'Americas', 'Asia Pacific', 'Middle East', 'Africa'],
      key_facilities: ['Vevey HQ', 'R&D Centers in 23 countries', '413 factories worldwide'],
      sustainability_initiatives: ['Net Zero by 2050', 'Regenerative Agriculture', 'Plastic-free packaging'],
      recent_news: ['Q3 2024 organic growth 2%', 'New plant-based product line', 'Expansion in Asia'],
      esg_rating: 'A-',
      credit_rating: 'AA',
      dividend_yield: '2.4%'
    },
    {
      name: 'UBS Group AG',
      industry: 'Financial Services',
      sector: 'Investment Banking & Brokerage',
      headquarters: 'Zurich, Switzerland',
      founded: '1862',
      employees: '72000',
      revenue: '$34.7B',
      market_cap: '$55B',
      revenue_growth: '12.1%',
      net_income: '$7.6B',
      profit_margin: '21.9%',
      description: 'Global financial services company providing wealth management, asset management and investment banking',
      website: 'https://www.ubs.com',
      stock_symbol: 'UBSG',
      exchange: 'SIX Swiss Exchange',
      fiscal_year_end: 'December',
      currency: 'CHF',
      ceo: 'Sergio Ermotti',
      chairman: 'Colm Kelleher',
      cfo: 'Todd Tuckner',
      key_services: ['Wealth Management', 'Investment Banking', 'Asset Management', 'Personal Banking'],
      business_divisions: ['Global Wealth Management', 'Investment Bank', 'Asset Management', 'Personal & Corporate Banking'],
      major_acquisitions: ['Credit Suisse (2023)', 'Wealthfront (2022)', 'Pure Alpha Tech (2021)'],
      competitors: ['JPMorgan Chase', 'Goldman Sachs', 'Morgan Stanley', 'Credit Suisse', 'Deutsche Bank'],
      geographic_presence: ['Switzerland', 'Americas', 'Asia Pacific', 'EMEA'],
      key_facilities: ['Zurich HQ', 'New York', 'London', 'Hong Kong', 'Singapore'],
      assets_under_management: '$3.2T',
      regulatory_compliance: ['FINMA', 'SEC', 'FCA', 'MAS'],
      recent_news: ['Credit Suisse integration', 'Wealth management growth', 'Asia expansion'],
      esg_rating: 'A',
      credit_rating: 'A+',
      dividend_yield: '6.1%'
    },
    {
      name: 'Amazon.com Inc.',
      industry: 'Technology/E-commerce',
      sector: 'Consumer Discretionary',
      headquarters: 'Seattle, Washington, USA',
      founded: '1994',
      employees: '1500000',
      revenue: '$574.8B',
      market_cap: '$1.7T',
      revenue_growth: '12.0%',
      net_income: '$30.4B',
      profit_margin: '5.3%',
      description: 'Multinational technology company focusing on e-commerce, cloud computing, digital streaming, and artificial intelligence',
      website: 'https://www.amazon.com',
      stock_symbol: 'AMZN',
      exchange: 'NASDAQ',
      fiscal_year_end: 'December',
      currency: 'USD',
      ceo: 'Andy Jassy',
      founder: 'Jeff Bezos',
      chairman: 'Jeff Bezos',
      cfo: 'Brian Olsavsky',
      key_services: ['E-commerce', 'AWS Cloud', 'Prime Video', 'Alexa', 'Advertising', 'Logistics'],
      business_segments: ['North America Consumer', 'International Consumer', 'AWS', 'Advertising'],
      major_acquisitions: ['MGM (2022)', 'Whole Foods (2017)', 'Ring (2018)', 'PillPack (2018)'],
      subsidiaries: ['AWS', 'Whole Foods', 'Ring', 'Twitch', 'IMDb', 'Goodreads'],
      competitors: ['Microsoft', 'Google', 'Walmart', 'Apple', 'Meta', 'Alibaba'],
      geographic_presence: ['United States', 'Canada', 'Europe', 'Asia', 'Latin America', 'Australia'],
      key_facilities: ['Seattle HQ', 'Arlington HQ2', '1000+ fulfillment centers', 'Data centers worldwide'],
      aws_services: ['EC2', 'S3', 'Lambda', 'RDS', 'SageMaker', 'Redshift'],
      prime_members: '200M+',
      marketplace_sellers: '9.7M',
      recent_news: ['AI integration across services', 'Climate Pledge initiatives', 'Healthcare expansion'],
      esg_rating: 'B',
      carbon_neutral_goal: '2040',
      r_and_d_spending: '$73.2B'
    },
    {
      name: 'Google LLC',
      industry: 'Technology',
      sector: 'Communication Services',
      headquarters: 'Mountain View, California, USA',
      founded: '1998',
      employees: '182502',
      revenue: '$307.4B',
      market_cap: '$2.1T',
      revenue_growth: '13.8%',
      net_income: '$73.8B',
      profit_margin: '24.0%',
      description: 'Multinational technology company specializing in Internet services and products',
      website: 'https://www.google.com',
      stock_symbol: 'GOOGL',
      exchange: 'NASDAQ',
      fiscal_year_end: 'December',
      currency: 'USD',
      parent_company: 'Alphabet Inc.',
      ceo: 'Sundar Pichai',
      founders: ['Larry Page', 'Sergey Brin'],
      chairman: 'John Hennessy',
      cfo: 'Ruth Porat',
      key_products: ['Search', 'YouTube', 'Android', 'Chrome', 'Gmail', 'Google Cloud', 'Maps'],
      business_segments: ['Google Search', 'YouTube Ads', 'Google Network', 'Google Cloud', 'Other Bets'],
      major_acquisitions: ['YouTube (2006)', 'Android (2005)', 'Nest (2014)', 'Fitbit (2021)', 'Mandiant (2022)'],
      subsidiaries: ['YouTube', 'Waymo', 'DeepMind', 'Verily', 'Wing', 'Calico'],
      competitors: ['Microsoft', 'Apple', 'Amazon', 'Meta', 'TikTok', 'Netflix'],
      geographic_presence: ['Global presence in 200+ countries'],
      key_facilities: ['Mountain View Googleplex', 'Global offices in 50+ countries', 'Data centers worldwide'],
      cloud_services: ['Compute Engine', 'BigQuery', 'AI Platform', 'Kubernetes Engine'],
      android_devices: '3B+ active devices',
      youtube_users: '2.7B monthly users',
      search_queries: '8.5B daily',
      recent_news: ['AI advancements with Bard', 'Cloud computing growth', 'Quantum computing research'],
      ai_projects: ['LaMDA', 'PaLM', 'Bard', 'AutoML', 'TensorFlow'],
      esg_rating: 'A-',
      carbon_neutral_since: '2007',
      renewable_energy: '100%'
    },
    {
      name: 'Pfizer Inc.',
      industry: 'Pharmaceuticals',
      sector: 'Healthcare',
      headquarters: 'New York, New York, USA',
      founded: '1849',
      employees: '83000',
      revenue: '$58.5B',
      market_cap: '$160B',
      revenue_growth: '-42.0%', // Post-COVID normalization
      net_income: '$2.1B',
      profit_margin: '3.6%',
      description: 'American multinational pharmaceutical and biotechnology corporation',
      website: 'https://www.pfizer.com',
      stock_symbol: 'PFE',
      exchange: 'NYSE',
      fiscal_year_end: 'December',
      currency: 'USD',
      ceo: 'Albert Bourla',
      chairman: 'Albert Bourla',
      cfo: 'David Denton',
      key_products: ['Comirnaty COVID-19 Vaccine', 'Paxlovid', 'Prevnar', 'Ibrance', 'Eliquis', 'Abrysvo'],
      therapeutic_areas: ['Oncology', 'Internal Medicine', 'Hospital', 'Vaccines', 'Inflammation & Immunology'],
      major_acquisitions: ['Seagen (2023)', 'Array BioPharma (2019)', 'Medivation (2016)', 'Hospira (2015)'],
      key_partnerships: ['BioNTech', 'Viatris', 'Myovant Sciences', 'Sangamo Therapeutics'],
      competitors: ['Johnson & Johnson', 'Roche', 'Novartis', 'Merck', 'AbbVie', 'Bristol Myers Squibb'],
      geographic_presence: ['United States', 'Europe', 'Asia', 'Latin America', 'Africa', 'Middle East'],
      key_facilities: ['NYC HQ', 'Research sites globally', 'Manufacturing in 40+ countries'],
      pipeline_drugs: ['200+ programs in development'],
      r_and_d_spending: '$10.9B',
      fda_approvals_2024: ['Abrysvo', 'Elrexfio', 'Nurtec ODT'],
      vaccine_portfolio: ['COVID-19', 'Pneumococcal', 'RSV', 'Meningococcal'],
      recent_news: ['Seagen acquisition complete', 'Oncology pipeline expansion', 'RSV vaccine approval'],
      patent_portfolio: ['10000+ patents worldwide'],
      esg_rating: 'A-',
      global_health_initiatives: ['Medicines for underserved populations', 'Pandemic preparedness'],
      clinical_trials: ['500+ ongoing studies']
    }
  ];

  beforeAll(async () => {
    // Initialize services
    dbService = new DatabaseService({ dbPath, keyPath: encryptionKeyPath });
    await dbService.initialize();

    await createCompanySystemSchema(dbService);

    kgService = new KnowledgeGraphService(dbService);
    await kgService.initialize();

    contactService = new ContactService(dbService);
    await contactService.initialize();
  });

  afterAll(async () => {
    if (dbService) {
      await dbService.shutdown();
    }

    try {
      if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
      if (fs.existsSync(encryptionKeyPath)) fs.unlinkSync(encryptionKeyPath);
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch (err) {
      console.error('Error cleaning up test files:', err);
    }
  });

  describe('Comprehensive Company Entity Creation', () => {
    let companyEntityIds: Map<string, string> = new Map();

    test('should create all companies with comprehensive metadata', async () => {
      for (const companyData of TEST_COMPANIES) {
        const entityResult = await kgService.createEntity({
          name: companyData.name,
          type: 'company',
          metadata: {
            // Basic info
            industry: companyData.industry,
            sector: companyData.sector,
            headquarters: companyData.headquarters,
            founded: companyData.founded,
            website: companyData.website,
            
            // Financial data
            employees: companyData.employees,
            revenue: companyData.revenue,
            market_cap: companyData.market_cap,
            revenue_growth: companyData.revenue_growth,
            net_income: companyData.net_income,
            profit_margin: companyData.profit_margin,
            
            // Stock info
            stock_symbol: companyData.stock_symbol,
            exchange: companyData.exchange,
            fiscal_year_end: companyData.fiscal_year_end,
            currency: companyData.currency,
            dividend_yield: companyData.dividend_yield,
            
            // Leadership
            ceo: companyData.ceo,
            chairman: companyData.chairman,
            cfo: companyData.cfo,
            founders: companyData.founders,
            
            // Business info
            parent_company: companyData.parent_company,
            key_products: companyData.key_products,
            key_services: companyData.key_services,
            key_brands: companyData.key_brands,
            business_segments: companyData.business_segments,
            business_divisions: companyData.business_divisions,
            therapeutic_areas: companyData.therapeutic_areas,
            
            // Strategic info
            major_acquisitions: companyData.major_acquisitions,
            subsidiaries: companyData.subsidiaries,
            key_partnerships: companyData.key_partnerships,
            competitors: companyData.competitors,
            
            // Operations
            geographic_presence: companyData.geographic_presence,
            key_facilities: companyData.key_facilities,
            
            // Technology/Innovation
            r_and_d_spending: companyData.r_and_d_spending,
            ai_projects: companyData.ai_projects,
            pipeline_drugs: companyData.pipeline_drugs,
            patent_portfolio: companyData.patent_portfolio,
            
            // ESG
            esg_rating: companyData.esg_rating,
            sustainability_initiatives: companyData.sustainability_initiatives,
            carbon_neutral_goal: companyData.carbon_neutral_goal,
            carbon_neutral_since: companyData.carbon_neutral_since,
            renewable_energy: companyData.renewable_energy,
            
            // Industry-specific metrics
            assets_under_management: companyData.assets_under_management,
            prime_members: companyData.prime_members,
            youtube_users: companyData.youtube_users,
            android_devices: companyData.android_devices,
            search_queries: companyData.search_queries,
            clinical_trials: companyData.clinical_trials
          },
          confidence_score: 1.0,
          source: 'manual'
        });

        expect(entityResult.success).toBe(true);
        expect(entityResult.data).toBeDefined();

        const entity = entityResult.data as Entity;
        companyEntityIds.set(companyData.name, entity.id);

        // Verify comprehensive metadata
        expect(entity.name).toBe(companyData.name);
        expect(entity.metadata.industry).toBe(companyData.industry);
        expect(entity.metadata.revenue).toBe(companyData.revenue);
        expect(entity.metadata.ceo).toBe(companyData.ceo);
        expect(entity.metadata.stock_symbol).toBe(companyData.stock_symbol);

        console.log(`✅ Created comprehensive entity for ${companyData.name} with ${Object.keys(entity.metadata).length} metadata fields`);
      }
    });

    test('should add comprehensive observations for each company', async () => {
      for (const companyData of TEST_COMPANIES) {
        const entityId = companyEntityIds.get(companyData.name)!;

        // Create detailed observations covering all aspects
        const observations = [
          // Identity observations
          { content: companyData.description, observation_type: 'identity' as const, category: 'description' },
          { content: companyData.website, observation_type: 'identity' as const, category: 'website' },
          { content: companyData.stock_symbol, observation_type: 'identity' as const, category: 'stock_symbol' },
          { content: `Listed on ${companyData.exchange}`, observation_type: 'identity' as const, category: 'stock_exchange' },
          
          // Financial facts
          { content: `Founded in ${companyData.founded}`, observation_type: 'fact' as const, category: 'history' },
          { content: `${companyData.employees} employees globally`, observation_type: 'fact' as const, category: 'workforce' },
          { content: `Annual revenue of ${companyData.revenue}`, observation_type: 'fact' as const, category: 'financial' },
          { content: `Market capitalization: ${companyData.market_cap}`, observation_type: 'fact' as const, category: 'valuation' },
          { content: `Revenue growth: ${companyData.revenue_growth}`, observation_type: 'fact' as const, category: 'growth' },
          { content: `Net income: ${companyData.net_income}`, observation_type: 'fact' as const, category: 'profitability' },
          { content: `Profit margin: ${companyData.profit_margin}`, observation_type: 'fact' as const, category: 'efficiency' },
          
          // Leadership facts
          { content: `CEO: ${companyData.ceo}`, observation_type: 'fact' as const, category: 'leadership' },
          { content: `Chairman: ${companyData.chairman}`, observation_type: 'fact' as const, category: 'governance' },
          { content: `CFO: ${companyData.cfo}`, observation_type: 'fact' as const, category: 'leadership' },
          
          // Business facts
          { content: `Headquarters: ${companyData.headquarters}`, observation_type: 'fact' as const, category: 'location' },
          { content: `Primary industry: ${companyData.industry}`, observation_type: 'fact' as const, category: 'industry' },
          { content: `Market sector: ${companyData.sector}`, observation_type: 'fact' as const, category: 'sector' },
          
          // ESG observations  
          { content: `ESG Rating: ${companyData.esg_rating}`, observation_type: 'fact' as const, category: 'esg' },
          
          // Industry-specific observations
          ...(companyData.r_and_d_spending ? [{ content: `R&D spending: ${companyData.r_and_d_spending}`, observation_type: 'fact' as const, category: 'innovation' }] : []),
          ...(companyData.assets_under_management ? [{ content: `Assets under management: ${companyData.assets_under_management}`, observation_type: 'fact' as const, category: 'financial_services' }] : []),
          ...(companyData.prime_members ? [{ content: `Prime members: ${companyData.prime_members}`, observation_type: 'fact' as const, category: 'customer_base' }] : []),
          ...(companyData.youtube_users ? [{ content: `YouTube users: ${companyData.youtube_users}`, observation_type: 'fact' as const, category: 'user_base' }] : []),
          ...(companyData.clinical_trials ? [{ content: `Clinical trials: ${companyData.clinical_trials}`, observation_type: 'fact' as const, category: 'pharmaceutical' }] : [])
        ];

        // Add structured observations for complex data
        if (companyData.key_products) {
          observations.push({
            content: `Key products/services portfolio`,
            observation_type: 'fact' as const,
            category: 'products',
            value_type: 'json' as const,
            structured_value: { products: companyData.key_products }
          });
        }

        if (companyData.key_brands) {
          observations.push({
            content: `Brand portfolio`,
            observation_type: 'fact' as const,
            category: 'brands',
            value_type: 'json' as const,
            structured_value: { brands: companyData.key_brands }
          });
        }

        if (companyData.competitors) {
          observations.push({
            content: `Key competitors`,
            observation_type: 'fact' as const,
            category: 'competitive_landscape',
            value_type: 'json' as const,
            structured_value: { competitors: companyData.competitors }
          });
        }

        if (companyData.major_acquisitions) {
          observations.push({
            content: `Recent major acquisitions`,
            observation_type: 'fact' as const,
            category: 'acquisitions',
            value_type: 'json' as const,
            structured_value: { acquisitions: companyData.major_acquisitions }
          });
        }

        if (companyData.geographic_presence) {
          observations.push({
            content: `Global presence`,
            observation_type: 'fact' as const,
            category: 'geography',
            value_type: 'json' as const,
            structured_value: { regions: companyData.geographic_presence }
          });
        }

        // Add all observations
        for (const obsData of observations) {
          const obsResult = await kgService.addObservation({
            entity_id: entityId,
            ...obsData,
            confidence_score: 1.0,
            source: 'manual'
          });

          expect(obsResult.success).toBe(true);
        }

        console.log(`✅ Added ${observations.length} comprehensive observations for ${companyData.name}`);
      }
    });

    test('should create detailed leadership and subsidiary relationships', async () => {
      // Create comprehensive leadership relationships
      const leadershipData = [
        { name: 'Mark Schneider', company: 'Nestlé S.A.', role: 'CEO', nationality: 'German-American', background: 'Former Fresenius CEO' },
        { name: 'Paul Bulcke', company: 'Nestlé S.A.', role: 'Chairman', nationality: 'Belgian', background: 'Former Nestlé CEO' },
        { name: 'Sergio Ermotti', company: 'UBS Group AG', role: 'CEO', nationality: 'Swiss-Italian', background: 'Former UBS CEO, returned 2023' },
        { name: 'Colm Kelleher', company: 'UBS Group AG', role: 'Chairman', nationality: 'Irish', background: 'Former Morgan Stanley President' },
        { name: 'Andy Jassy', company: 'Amazon.com Inc.', role: 'CEO', nationality: 'American', background: 'Former AWS CEO' },
        { name: 'Jeff Bezos', company: 'Amazon.com Inc.', role: 'Executive Chairman', nationality: 'American', background: 'Founder' },
        { name: 'Sundar Pichai', company: 'Google LLC', role: 'CEO', nationality: 'Indian-American', background: 'Chrome and Android development' },
        { name: 'Albert Bourla', company: 'Pfizer Inc.', role: 'CEO', nationality: 'Greek', background: 'Veterinarian, 25+ years at Pfizer' }
      ];

      for (const leader of leadershipData) {
        // Create person entity
        const personResult = await kgService.createEntity({
          name: leader.name,
          type: 'person',
          metadata: { 
            role: leader.role,
            nationality: leader.nationality,
            background: leader.background,
            company: leader.company
          },
          confidence_score: 1.0,
          source: 'manual'
        });

        expect(personResult.success).toBe(true);
        const personId = (personResult.data as Entity).id;
        const companyId = companyEntityIds.get(leader.company)!;

        // Create leadership relationship
        const relationResult = await kgService.createRelation({
          from_entity_id: personId,
          to_entity_id: companyId,
          relation_type: leader.role.toLowerCase().replace(' ', '_'),
          strength: 1.0,
          confidence_score: 1.0,
          metadata: { 
            role: leader.role,
            leadership_level: 'executive',
            appointment_type: 'board_appointed'
          },
          source: 'manual'
        });

        expect(relationResult.success).toBe(true);
        console.log(`✅ Created leadership relationship: ${leader.name} (${leader.role}) → ${leader.company}`);
      }
    });

    test('should create industry and competitive relationships', async () => {
      // Create industry groupings
      const industryGroups = {
        'Swiss Financial Services': ['Nestlé S.A.', 'UBS Group AG'],
        'Technology Giants': ['Amazon.com Inc.', 'Google LLC'],
        'Cloud Computing': ['Amazon.com Inc.', 'Google LLC'],
        'Big Pharma': ['Pfizer Inc.']
      };

      for (const [industryName, companies] of Object.entries(industryGroups)) {
        // Create industry entity
        const industryResult = await kgService.createEntity({
          name: industryName,
          type: 'topic',
          metadata: { 
            category: 'industry_group',
            member_count: companies.length
          },
          confidence_score: 0.9,
          source: 'ai_inference'
        });

        if (industryResult.success) {
          const industryId = (industryResult.data as Entity).id;

          // Link companies to industry
          for (const companyName of companies) {
            const companyId = companyEntityIds.get(companyName);
            if (companyId) {
              await kgService.createRelation({
                from_entity_id: companyId,
                to_entity_id: industryId,
                relation_type: 'member_of',
                strength: 0.9,
                confidence_score: 0.9,
                source: 'ai_inference'
              });
            }
          }

          console.log(`✅ Created industry group: ${industryName} with ${companies.length} members`);
        }
      }

      // Create competitive relationships
      const competitiveRelationships = [
        { company1: 'Amazon.com Inc.', company2: 'Google LLC', type: 'cloud_competitor' },
        { company1: 'Google LLC', company2: 'Amazon.com Inc.', type: 'advertising_competitor' }
      ];

      for (const comp of competitiveRelationships) {
        const company1Id = companyEntityIds.get(comp.company1);
        const company2Id = companyEntityIds.get(comp.company2);

        if (company1Id && company2Id) {
          await kgService.createRelation({
            from_entity_id: company1Id,
            to_entity_id: company2Id,
            relation_type: 'competitor',
            relation_subtype: comp.type,
            strength: 0.8,
            confidence_score: 0.9,
            is_bidirectional: true,
            source: 'ai_inference'
          });

          console.log(`✅ Created competitive relationship: ${comp.company1} ↔ ${comp.company2} (${comp.type})`);
        }
      }
    });
  });

  describe('Advanced Company Data Retrieval and Analysis', () => {
    test('should retrieve companies with comprehensive data filtering', async () => {
      // Test by revenue size
      const largeCompanies = await kgService.searchEntities({
        type: 'company'
      });

      expect(largeCompanies.success).toBe(true);
      const companies = largeCompanies.data as Entity[];
      
      // Filter by revenue (companies with >$100B revenue)
      const highRevenueCompanies = companies.filter(c => {
        const revenue = c.metadata?.revenue;
        if (revenue && typeof revenue === 'string') {
          const revenueNum = parseFloat(revenue.replace(/[$B]/g, ''));
          return revenueNum > 100;
        }
        return false;
      });

      expect(highRevenueCompanies.length).toBeGreaterThanOrEqual(3); // Amazon, Google, Nestlé
      console.log(`🔍 High-revenue companies (>$100B):`, highRevenueCompanies.map(c => c.name));

      // Test by geographic presence
      const swissCompanies = companies.filter(c => 
        c.metadata?.headquarters?.includes('Switzerland')
      );
      expect(swissCompanies.length).toBe(2); // Nestlé, UBS

      // Test by industry
      const techCompanies = companies.filter(c => 
        c.metadata?.industry?.toLowerCase().includes('technology')
      );
      expect(techCompanies.length).toBe(2); // Amazon, Google

      console.log(`🌍 Swiss companies:`, swissCompanies.map(c => c.name));
      console.log(`💻 Technology companies:`, techCompanies.map(c => c.name));
    });

    test('should analyze comprehensive observation patterns', async () => {
      const nestleId = companyEntityIds.get('Nestlé S.A.')!;
      const summaryResult = await kgService.getObservationSummary(nestleId);

      expect(summaryResult.success).toBe(true);
      const summary = summaryResult.data!;

      // Should have comprehensive observations
      expect(summary.identity_facts.length).toBeGreaterThanOrEqual(4);
      expect(summary.recent_observations.length).toBeGreaterThanOrEqual(20);

      // Check for specific observation categories
      const observations = summary.recent_observations;
      const categories = observations.map(o => o.category);
      
      expect(categories).toContain('financial');
      expect(categories).toContain('leadership');
      expect(categories).toContain('products');
      expect(categories).toContain('geography');

      // Check for structured data
      const structuredObs = observations.filter(o => o.value_type === 'json');
      expect(structuredObs.length).toBeGreaterThanOrEqual(1);

      console.log(`📋 Nestlé comprehensive data:`, {
        identity_facts: summary.identity_facts.length,
        total_observations: summary.recent_observations.length,
        categories: [...new Set(categories)],
        structured_observations: structuredObs.length
      });
    });

    test('should perform advanced company analytics', async () => {
      const statsResult = await kgService.getEntityStats();
      expect(statsResult.success).toBe(true);

      const stats = statsResult.data!;
      
      // Verify comprehensive data creation
      expect(stats.entities_by_type.company).toBe(5); // Our 5 companies
      expect(stats.entities_by_type.person).toBeGreaterThanOrEqual(8); // 8 executives
      expect(stats.entities_by_type.topic).toBeGreaterThanOrEqual(4); // Industry groups

      // Check relation diversity
      expect(stats.relations_by_type.ceo).toBeGreaterThanOrEqual(5);
      expect(stats.relations_by_type.chairman).toBeGreaterThanOrEqual(2);
      expect(stats.relations_by_type.member_of).toBeGreaterThanOrEqual(7);

      console.log('📊 Comprehensive knowledge graph statistics:', {
        companies: stats.entities_by_type.company,
        executives: stats.entities_by_type.person,
        industry_groups: stats.entities_by_type.topic,
        total_observations: stats.total_observations,
        total_relations: stats.total_relations,
        relation_types: Object.keys(stats.relations_by_type).length
      });

      // Verify data richness
      expect(stats.total_observations).toBeGreaterThanOrEqual(100); // Rich observation data
      expect(stats.total_relations).toBeGreaterThanOrEqual(15); // Complex relationships
    });

    test('should validate financial data accuracy', async () => {
      // Test specific financial data points
      const amazonId = companyEntityIds.get('Amazon.com Inc.')!;
      const amazonResult = await kgService.getEntity(amazonId);
      
      expect(amazonResult.success).toBe(true);
      const amazon = amazonResult.data!;

      // Verify comprehensive financial metadata
      expect(amazon.metadata.revenue).toBe('$574.8B');
      expect(amazon.metadata.market_cap).toBe('$1.7T');
      expect(amazon.metadata.employees).toBe('1500000');
      expect(amazon.metadata.ceo).toBe('Andy Jassy');
      expect(amazon.metadata.stock_symbol).toBe('AMZN');
      expect(amazon.metadata.exchange).toBe('NASDAQ');

      // Verify industry-specific data
      expect(amazon.metadata.prime_members).toBe('200M+');
      expect(amazon.metadata.r_and_d_spending).toBe('$73.2B');

      console.log(`💰 Amazon financial verification complete:`, {
        revenue: amazon.metadata.revenue,
        market_cap: amazon.metadata.market_cap,
        prime_members: amazon.metadata.prime_members,
        r_and_d: amazon.metadata.r_and_d_spending
      });
    });

    test('should validate pharmaceutical industry specifics', async () => {
      const pfizerId = companyEntityIds.get('Pfizer Inc.')!;
      const pfizerResult = await kgService.getEntity(pfizerId);

      expect(pfizerResult.success).toBe(true);
      const pfizer = pfizerResult.data!;

      // Verify pharmaceutical-specific data
      expect(pfizer.metadata.therapeutic_areas).toContain('Oncology');
      expect(pfizer.metadata.r_and_d_spending).toBe('$10.9B');
      expect(pfizer.metadata.clinical_trials).toBe('500+ ongoing studies');
      expect(pfizer.metadata.pipeline_drugs).toBe('200+ programs in development');

      // Check observations for pharmaceutical data
      const observations = pfizer.observations || [];
      const clinicalTrialsObs = observations.find(o => o.category === 'pharmaceutical');
      expect(clinicalTrialsObs).toBeDefined();

      console.log(`💊 Pfizer pharmaceutical data verified:`, {
        therapeutic_areas: pfizer.metadata.therapeutic_areas?.length,
        r_and_d_spending: pfizer.metadata.r_and_d_spending,
        clinical_trials: pfizer.metadata.clinical_trials,
        pipeline_drugs: pfizer.metadata.pipeline_drugs
      });
    });
  });
});

// Helper function to create company system test schema
async function createCompanySystemSchema(db: DatabaseService): Promise<void> {
  // [Schema creation code remains the same as before]
  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS entities (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('person', 'company', 'event', 'project', 'location', 'skill', 'topic')),
      subtype TEXT,
      metadata JSON,
      confidence_score REAL DEFAULT 1.0 CHECK (confidence_score >= 0.0 AND confidence_score <= 1.0),
      source TEXT DEFAULT 'manual' CHECK (source IN ('manual', 'ai_inference', 'email_parsing', 'calendar_analysis', 'linkedin_scraping', 'import')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS observations (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      content TEXT NOT NULL,
      observation_type TEXT NOT NULL CHECK (observation_type IN ('identity', 'behavior', 'preference', 'goal', 'fact', 'skill', 'interest', 'communication_style', 'availability')),
      category TEXT,
      value_type TEXT DEFAULT 'text' CHECK (value_type IN ('text', 'number', 'boolean', 'date', 'json')),
      structured_value JSON,
      confidence_score REAL DEFAULT 1.0 CHECK (confidence_score >= 0.0 AND confidence_score <= 1.0),
      source TEXT DEFAULT 'manual' CHECK (source IN ('manual', 'ai_inference', 'email_parsing', 'calendar_analysis', 'linkedin_scraping', 'conversation')),
      source_reference TEXT,
      tags TEXT,
      validated_by_user BOOLEAN DEFAULT FALSE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
    )
  `);

  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS entity_relations (
      id TEXT PRIMARY KEY,
      from_entity_id TEXT NOT NULL,
      to_entity_id TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      relation_subtype TEXT,
      strength REAL DEFAULT 1.0 CHECK (strength >= 0.0 AND strength <= 1.0),
      confidence_score REAL DEFAULT 1.0 CHECK (confidence_score >= 0.0 AND confidence_score <= 1.0),
      is_bidirectional BOOLEAN DEFAULT FALSE,
      start_date DATE,
      end_date DATE,
      metadata JSON,
      source TEXT DEFAULT 'manual' CHECK (source IN ('manual', 'ai_inference', 'email_parsing', 'calendar_analysis', 'linkedin_scraping', 'company_tracking')),
      source_reference TEXT,
      interaction_count INTEGER DEFAULT 0,
      last_interaction_date DATETIME,
      tags TEXT,
      validated_by_user BOOLEAN DEFAULT FALSE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (from_entity_id) REFERENCES entities (id) ON DELETE CASCADE,
      FOREIGN KEY (to_entity_id) REFERENCES entities (id) ON DELETE CASCADE,
      CHECK (from_entity_id != to_entity_id)
    )
  `);

  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS contact_entities (
      contact_id TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      is_primary BOOLEAN DEFAULT TRUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (contact_id, entity_id),
      FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
    )
  `);

  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS company_entities (
      company_id TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      is_primary BOOLEAN DEFAULT TRUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (company_id, entity_id),
      FOREIGN KEY (entity_id) REFERENCES entities (id) ON DELETE CASCADE
    )
  `);

  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS knowledge_graph_metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      value_type TEXT DEFAULT 'string' CHECK (value_type IN ('string', 'number', 'boolean', 'json')),
      description TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // CRM tables for integration testing
  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS people (
      id TEXT PRIMARY KEY,
      first_name TEXT NOT NULL,
      last_name TEXT,
      email TEXT,
      phone TEXT,
      company TEXT,
      job_title TEXT,
      notes TEXT,
      linkedin TEXT,
      twitter TEXT,
      website TEXT,
      description TEXT,
      user_id TEXT NOT NULL,
      org_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);

  await db.dbRun(`
    CREATE TABLE IF NOT EXISTS companies (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      website TEXT,
      industry TEXT,
      size TEXT,
      description TEXT,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);

  // Create performance indexes
  const indexes = [
    'CREATE INDEX IF NOT EXISTS idx_entities_name ON entities(name)',
    'CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type)',
    'CREATE INDEX IF NOT EXISTS idx_entities_confidence ON entities(confidence_score)',
    'CREATE INDEX IF NOT EXISTS idx_observations_entity ON observations(entity_id)',
    'CREATE INDEX IF NOT EXISTS idx_observations_type ON observations(observation_type)',
    'CREATE INDEX IF NOT EXISTS idx_entity_relations_from ON entity_relations(from_entity_id)',
    'CREATE INDEX IF NOT EXISTS idx_entity_relations_to ON entity_relations(to_entity_id)',
    'CREATE INDEX IF NOT EXISTS idx_entity_relations_type ON entity_relations(relation_type)',
    'CREATE INDEX IF NOT EXISTS idx_company_entities_company ON company_entities(company_id)',
    'CREATE INDEX IF NOT EXISTS idx_company_entities_entity ON company_entities(entity_id)'
  ];

  for (const index of indexes) {
    await db.dbRun(index);
  }

  // Initialize metadata
  await db.dbRun(`
    INSERT OR REPLACE INTO knowledge_graph_metadata (key, value, value_type, description) VALUES 
    ('schema_version', '1.0.0', 'string', 'Knowledge graph schema version'),
    ('entity_count', '0', 'number', 'Total number of entities'),
    ('observation_count', '0', 'number', 'Total number of observations'),
    ('relation_count', '0', 'number', 'Total number of relations')
  `);
}
