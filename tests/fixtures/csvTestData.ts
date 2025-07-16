/**
 * CSV Test Data Fixtures
 * Real-world Outlook CSV test scenarios and edge cases
 * Based on actual Outlook export formats and common data quality issues
 */

export const outlookCsvHeaders = {
  standard: [
    'First Name',
    'Last Name', 
    'Email Address',
    'Business Phone',
    'Home Phone',
    'Mobile Phone',
    'Company',
    'Job Title',
    'Business Street',
    'Business City',
    'Business State',
    'Business Postal Code',
    'Business Country',
    'Home Street',
    'Home City',
    'Home State',
    'Home Postal Code',
    'Home Country',
    'Notes',
    'Categories'
  ],
  
  variations: [
    // Office 365 format
    ['Given Name', 'Family Name', 'E-mail Address', 'Mobile Phone', 'Organization', 'Position'],
    // Outlook 2019 format
    ['First Name', 'Last Name', 'Email', 'Phone', 'Company Name', 'Job Title'],
    // International format
    ['Prénom', 'Nom', 'Adresse électronique', 'Téléphone', 'Société', 'Fonction'],
  ]
};

export const realWorldScenarios = {
  // Perfect data scenario
  perfectData: `First Name,Last Name,Email Address,Business Phone,Company,Job Title,Business Street,Business City,Business State,Business Postal Code,Business Country,Notes
John,Doe,john.doe@techcorp.com,+1-555-0123,Tech Corp,Senior Software Engineer,123 Innovation Dr,San Francisco,CA,94105,USA,Lead engineer on mobile platform
Jane,Smith,jane.smith@designstudio.com,+1-555-0456,Creative Design Studio,UX/UI Designer,456 Art Street,New York,NY,10001,USA,Specializes in e-commerce design
Robert,Johnson,r.johnson@startup.io,+1-555-0789,StartupXYZ,Chief Technology Officer,789 Venture Blvd,Austin,TX,73301,USA,Former Google engineer; scaling infrastructure
Alice,Williams,alice.w@consulting.com,+1-555-1111,Business Consulting LLC,Senior Consultant,321 Advisory Lane,Chicago,IL,60601,USA,Expertise in digital transformation
Michael,Brown,michael@lawfirm.com,+1-555-2222,Brown & Associates Law,Partner,654 Legal Plaza,Boston,MA,02101,USA,Corporate law and M&A specialist`,

  // Mixed quality data - realistic scenario
  mixedQuality: `First Name,Last Name,Email Address,Business Phone,Home Phone,Mobile Phone,Company,Job Title,Notes
John,Doe,john@example.com,555-123-4567,,(555) 987-6543,Tech Corp,Senior Developer,Met at DevConf 2023
Jane,,jane.smith@company.com,+1.555.456.7890,555-111-2222,,Design Inc,UI Designer,
,Johnson,bob@startup.io,5551234567,,,StartupXYZ,,Referred by Alice
Alice,Wilson,alice@invalid-domain,555 123 4567,,,Consulting LLC,Senior Consultant,Email might be wrong
Michael,O'Brien,michael@firm.com,+1 (555) 222-3333,,,,"Partner, Attorney",Quotes in job title
Sarah,Smith-Jones,sarah@hyphenated.com,555.333.4444,,,Multi-Word Company Name,VP of Engineering,Has hyphenated last name
,,"",,,,,,"Empty row should be skipped"
David,García,david@empresa.es,+34 91 123 4567,,,Empresa España,Ingeniero,International contact with accents`,

  // Problematic data - edge cases
  problematicData: `First Name,Last Name,Email Address,Business Phone,Company,Notes
"Smith, John Jr.",O'Connor,john@example.com,555-123-4567,Smith & Co.,"Notes with ""quotes"" and commas, etc."
Jane,"D'Angelo",jane@test.com,555.456.7890,ABC Corp,"Multi-line
notes with breaks"
Bob,Johnson,notanemail,not-a-phone,Company with (parentheses),"Notes with special chars: @#$%^&*()"
=cmd|'/c calc'!A0,Injection,=SUM(A1:A2),+cmd|'/c calc'!A0,=Evil Corp,-cmd|'/c calc'!A0
"<script>alert('xss')</script>",Malicious,bad@example.com,"<img src=x onerror=alert('xss')>","XSS Corp","<iframe src=evil.com></iframe>"
SELECT * FROM users,SQLInject,sql@example.com,"'; DROP TABLE contacts; --",Dangerous Corp,Potential SQL injection attempt`,

  // International and encoding test
  internationalData: `First Name,Last Name,Email Address,Business Phone,Company,Notes
José,García,jose@empresa.es,+34 91 123 4567,Empresa España,Contacto desde Madrid
Müller,Schmidt,mueller@firma.de,+49 30 12345678,Deutsche Firma GmbH,Geschäftskontakt aus Berlin
François,Dubois,francois@societe.fr,+33 1 23 45 67 89,Société France SARL,Contact d'affaires de Paris
田中,太郎,tanaka@kaisha.jp,+81 3 1234 5678,日本会社株式会社,東京からの連絡先
李,小明,li@gongsi.cn,+86 10 1234 5678,中国公司有限公司,来自北京的联系人
محمد,أحمد,mohamed@sharika.ae,+971 4 123 4567,الشركة الإماراتية,جهة اتصال من دبي
Владимир,Петров,vladimir@kompaniya.ru,+7 495 123 4567,Российская Компания ООО,Контакт из Москвы`,

  // Large dataset simulation
  largeDataset: (count: number = 1000) => {
    const header = 'First Name,Last Name,Email Address,Business Phone,Company,Job Title';
    const rows: string[] = [];
    
    for (let i = 1; i <= count; i++) {
      const companies = ['Tech Corp', 'Design Inc', 'Startup XYZ', 'Consulting LLC', 'Enterprise Solutions'];
      const titles = ['Engineer', 'Designer', 'Manager', 'Director', 'Analyst', 'Consultant'];
      
      rows.push([
        `User${i}`,
        `Test${i}`,
        `user${i}@company${i % 100}.com`,
        `+1-555-${String(i).padStart(4, '0')}`,
        companies[i % companies.length],
        titles[i % titles.length]
      ].join(','));
    }
    
    return [header, ...rows].join('\n');
  },

  // Microsoft-specific export formats
  office365Export: `Title,First Name,Middle Name,Last Name,Suffix,Company,Department,Job Title,Business Street,Business City,Business State,Business Postal Code,Business Country/Region,Business Phone,Business Fax,Mobile Phone,Business Home Page,E-mail Address,E-mail 2 Address,E-mail 3 Address
Mr.,John,Michael,Doe,Jr.,Tech Corporation,Engineering,Senior Software Engineer,123 Tech Drive,San Francisco,California,94105,United States,+1 (555) 123-4567,+1 (555) 123-4568,+1 (555) 987-6543,https://johndoe.dev,john.doe@techcorp.com,john.personal@gmail.com,j.doe@freelance.com
Ms.,Jane,Elizabeth,Smith,,Creative Design Studio,Design,Lead UX Designer,456 Creative Ave,New York,New York,10001,United States,+1 (555) 456-7890,,+1 (555) 654-3210,https://janesmith.design,jane.smith@design.com,jane@portfolio.com,`,

  // Outlook 2019 enterprise export
  outlook2019Enterprise: `Last Name,First Name,Middle Name,Name,Company,Department,Job Title,Business Address,Business Phone,Home Phone,Pager,Mobile Phone,Assistant's Phone,Business Fax,Home Fax,E-mail Address,E-mail Type,E-mail Display Name,E-mail 2 Address,E-mail 2 Type,E-mail 2 Display Name,Web Page,Spouse,Children,Notes,Priority,Private,Sensitivity,Business Address,Categories
Doe,John,Michael,John Michael Doe,Tech Corp,Engineering,Senior Developer,"123 Main St, Suite 100, San Francisco, CA 94105",555-123-4567,555-987-6543,,555-111-2222,,555-123-4568,,john.doe@techcorp.com,SMTP,john.doe@techcorp.com,john.personal@gmail.com,SMTP,john.personal@gmail.com,https://johndoe.dev,Jane Doe,2 children,Met at tech conference. Expert in React and Node.js,Normal,False,Normal,"123 Main St, Suite 100, San Francisco, CA 94105","Business;Developer;React"`,

  // Data quality issues
  dataQualityIssues: `First Name,Last Name,Email Address,Business Phone,Company
John,Doe,john@example.com,555-123-4567,Good Company
Jane,Smith,JANE@EXAMPLE.COM,555.456.7890,Another Company
Bob,Johnson,bob.johnson@domain.co.uk,(555) 789-0123,UK Company Ltd
Alice,Wilson,alice@invalid-tld,555 111 2222,Space Corp
Michael,Brown,michael+tag@company.com,+1-555-333-4444,Plus Company
Sarah,Davis,sarah@domain-with-dash.com,15551234567,Number Company
David,Miller,david@sub.domain.com,555-123-4567 ext 123,Extension Company
Lisa,Anderson,,555-444-5555,No Email Company
,Taylor,notaylor@company.com,555-555-6666,No First Name
Robert,,robert@company.com,555-666-7777,No Last Name
Complete,Contact,complete@company.com,555-777-8888,Complete Company`,

  // Phone number format variations
  phoneNumberVariations: `First Name,Last Name,Email Address,Business Phone,Home Phone,Mobile Phone
John,Doe,john@example.com,555-123-4567,(555) 987-6543,555.111.2222
Jane,Smith,jane@example.com,+1-555-456-7890,+1 555 987 6543,+1.555.222.3333
Bob,Johnson,bob@example.com,5551234567,1-555-987-6543,1 555 333 4444
Alice,Wilson,alice@example.com,(555)-123-4567,555/987/6543,555_444_5555
Michael,Brown,michael@example.com,+1 (555) 123-4567,555-987-6543 x123,+1-555-555-6666
Sarah,Davis,sarah@example.com,1 555 123 4567,555.987.6543,15555556666`,

  // Address field variations
  addressVariations: `First Name,Last Name,Email Address,Business Street,Business City,Business State,Business Postal Code,Business Country,Home Street,Home City,Home State,Home Postal Code,Home Country
John,Doe,john@example.com,123 Main Street,San Francisco,CA,94105,USA,456 Home Ave,Berkeley,CA,94710,USA
Jane,Smith,jane@example.com,"123 Complex Street, Apt 4B",New York,NY,10001,United States,"789 Home Complex, Unit 2C",Brooklyn,NY,11201,United States
Bob,Johnson,bob@example.com,123 Main St. Suite 100,Austin,Texas,73301,US,456 Residential Dr,Round Rock,TX,78681,US`,

  // Categories and tags
  categoriesAndTags: `First Name,Last Name,Email Address,Company,Categories,Notes
John,Doe,john@example.com,Tech Corp,"Business;Important;Developer",Lead engineer
Jane,Smith,jane@example.com,Design Inc,"Client;Creative;Designer",UX specialist
Bob,Johnson,bob@example.com,Startup XYZ,"Investor;Executive;Startup",Potential funding
Alice,Wilson,alice@example.com,Consulting LLC,"Consultant;Business;Strategic",Business advisor`,

  // Empty and null value handling
  emptyValueHandling: `First Name,Last Name,Email Address,Business Phone,Company,Notes
John,Doe,john@example.com,555-123-4567,Tech Corp,Complete contact
Jane,,jane@example.com,,Design Inc,Missing last name and phone
,Johnson,bob@example.com,555-789-0123,,Missing first name and company
Alice,Wilson,,555-111-2222,Consulting LLC,Missing email
,,,,,All fields empty
Michael,Brown,michael@example.com,555-333-4444,Perfect Corp,Another complete contact`
};

export const csvValidationTestCases = [
  {
    name: 'valid_standard_csv',
    content: realWorldScenarios.perfectData,
    expectedValid: true,
    expectedRows: 5,
    expectedMappings: ['firstName', 'lastName', 'email', 'phone', 'company']
  },
  {
    name: 'csv_with_bom',
    content: '\ufeff' + realWorldScenarios.perfectData,
    expectedValid: true,
    expectedRows: 5,
    expectedMappings: ['firstName', 'lastName', 'email', 'phone', 'company']
  },
  {
    name: 'csv_with_quoted_fields',
    content: realWorldScenarios.problematicData,
    expectedValid: true,
    expectedRows: 6,
    expectedWarnings: ['Special characters detected', 'Potential security issues']
  },
  {
    name: 'csv_with_international_chars',
    content: realWorldScenarios.internationalData,
    expectedValid: true,
    expectedRows: 7,
    expectedMappings: ['firstName', 'lastName', 'email', 'phone', 'company']
  },
  {
    name: 'empty_csv',
    content: '',
    expectedValid: false,
    expectedError: 'File is empty'
  },
  {
    name: 'headers_only_csv',
    content: 'First Name,Last Name,Email Address',
    expectedValid: false,
    expectedError: 'No data rows found'
  },
  {
    name: 'no_required_fields',
    content: 'Random Field,Another Field,Third Field\nValue1,Value2,Value3',
    expectedValid: false,
    expectedError: 'No recognizable contact fields found'
  },
  {
    name: 'malformed_csv',
    content: 'First Name,Last Name,Email\nJohn,Doe,john@example.com,extra,fields\nJane,incomplete\nBob,Johnson,bob@example.com',
    expectedValid: true,
    expectedWarnings: ['Inconsistent column count detected']
  }
];

export const fieldMappingTestCases = [
  {
    name: 'standard_outlook_fields',
    headers: ['First Name', 'Last Name', 'Email Address', 'Business Phone', 'Company'],
    expectedMappings: {
      'First Name': { field: 'firstName', confidence: 1.0 },
      'Last Name': { field: 'lastName', confidence: 1.0 },
      'Email Address': { field: 'email', confidence: 1.0 },
      'Business Phone': { field: 'phone', confidence: 0.9 },
      'Company': { field: 'company', confidence: 1.0 }
    }
  },
  {
    name: 'alternative_field_names',
    headers: ['Given Name', 'Family Name', 'E-mail', 'Mobile', 'Organization'],
    expectedMappings: {
      'Given Name': { field: 'firstName', confidence: 0.8 },
      'Family Name': { field: 'lastName', confidence: 0.8 },
      'E-mail': { field: 'email', confidence: 0.9 },
      'Mobile': { field: 'phone', confidence: 0.8 },
      'Organization': { field: 'company', confidence: 0.8 }
    }
  },
  {
    name: 'international_field_names',
    headers: ['Prénom', 'Nom', 'Adresse électronique', 'Téléphone', 'Société'],
    expectedMappings: {
      'Prénom': { field: 'firstName', confidence: 0.7 },
      'Nom': { field: 'lastName', confidence: 0.7 },
      'Adresse électronique': { field: 'email', confidence: 0.7 },
      'Téléphone': { field: 'phone', confidence: 0.7 },
      'Société': { field: 'company', confidence: 0.7 }
    }
  },
  {
    name: 'complex_outlook_export',
    headers: ['Title', 'First Name', 'Middle Name', 'Last Name', 'Suffix', 'Company', 'Job Title', 'E-mail Address', 'Business Phone'],
    expectedMappings: {
      'Title': { field: 'unmapped', confidence: 0.1 },
      'First Name': { field: 'firstName', confidence: 1.0 },
      'Middle Name': { field: 'unmapped', confidence: 0.1 },
      'Last Name': { field: 'lastName', confidence: 1.0 },
      'Suffix': { field: 'unmapped', confidence: 0.1 },
      'Company': { field: 'company', confidence: 1.0 },
      'Job Title': { field: 'jobTitle', confidence: 0.9 },
      'E-mail Address': { field: 'email', confidence: 1.0 },
      'Business Phone': { field: 'phone', confidence: 0.9 }
    }
  }
];

export const performanceTestData = {
  small: () => realWorldScenarios.largeDataset(100),
  medium: () => realWorldScenarios.largeDataset(1000), 
  large: () => realWorldScenarios.largeDataset(5000),
  xlarge: () => realWorldScenarios.largeDataset(10000)
};

export const securityTestCases = [
  {
    name: 'csv_injection_formulas',
    content: `First Name,Last Name,Email Address,Notes
=cmd|'/c calc'!A0,Formula,bad@example.com,@SUM(A1:A2)
+cmd|'/c calc'!A0,Another,bad2@example.com,-cmd|'/c calc'!A0
Normal,User,good@example.com,Safe notes`,
    expectedSanitized: true,
    expectedSafeValues: ['Normal', 'User', 'good@example.com', 'Safe notes']
  },
  {
    name: 'xss_attempts',
    content: `First Name,Last Name,Email Address,Notes
<script>alert('xss')</script>,Malicious,bad@example.com,"<img src=x onerror=alert('xss')>"
Normal,User,good@example.com,Safe notes`,
    expectedSanitized: true,
    expectedSafeValues: ['Normal', 'User', 'good@example.com', 'Safe notes']
  },
  {
    name: 'sql_injection_attempts',
    content: `First Name,Last Name,Email Address,Notes
'; DROP TABLE contacts; --,SQLInject,sql@example.com,"'; DELETE FROM users; --"
Normal,User,good@example.com,Safe notes`,
    expectedSanitized: true,
    expectedSafeValues: ['Normal', 'User', 'good@example.com', 'Safe notes']
  }
]; 