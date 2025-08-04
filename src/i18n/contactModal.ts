/**
 * Contact Modal Internationalization
 * Multi-language support for EU markets
 */

export interface ContactModalTranslations {
  // Modal title and actions
  modalTitle: string;
  createContact: string;
  updateContact: string;
  cancel: string;
  save: string;
  saving: string;
  
  // Form fields
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  company: string;
  jobTitle: string;
  linkedinUrl: string;
  notes: string;
  
  // Field labels and hints
  required: string;
  optional: string;
  addAnother: string;
  addEmail: string;
  addPhone: string;
  addMeetingId: string;
  
  // Validation messages
  fieldRequired: string;
  invalidEmail: string;
  invalidPhone: string;
  invalidLinkedIn: string;
  
  // GDPR consent
  gdprTitle: string;
  consentRequired: string;
  dataProcessingConsent: string;
  marketingConsent: string;
  analyticsConsent: string;
  privacyPolicy: string;
  
  // Success/error messages
  contactCreated: string;
  contactUpdated: string;
  duplicateDetected: string;
  saveFailed: string;
  
  // Phone formatting
  phoneCountryHint: string;
  phoneFormatHint: string;
}

export const CONTACT_MODAL_TRANSLATIONS: Record<string, ContactModalTranslations> = {
  // English (default)
  en: {
    modalTitle: 'Add New Contact',
    createContact: 'Create Contact',
    updateContact: 'Update Contact',
    cancel: 'Cancel',
    save: 'Save',
    saving: 'Saving...',
    
    firstName: 'First Name',
    lastName: 'Last Name',
    email: 'Email',
    phone: 'Phone',
    company: 'Company',
    jobTitle: 'Job Title',
    linkedinUrl: 'LinkedIn URL',
    notes: 'Notes',
    
    required: 'Required',
    optional: 'Optional',
    addAnother: 'Add another',
    addEmail: 'Add email',
    addPhone: 'Add phone',
    addMeetingId: 'Add meeting ID',
    
    fieldRequired: 'This field is required',
    invalidEmail: 'Please enter a valid email address',
    invalidPhone: 'Please enter a valid phone number',
    invalidLinkedIn: 'Please enter a valid LinkedIn URL',
    
    gdprTitle: 'Data Processing Consent',
    consentRequired: 'Please review and accept our data processing terms',
    dataProcessingConsent: 'I consent to processing my contact data for CRM purposes',
    marketingConsent: 'I consent to receiving marketing communications',
    analyticsConsent: 'I consent to usage analytics for service improvement',
    privacyPolicy: 'Privacy Policy',
    
    contactCreated: 'Contact created successfully',
    contactUpdated: 'Contact updated successfully',
    duplicateDetected: 'Duplicate contact detected',
    saveFailed: 'Failed to save contact',
    
    phoneCountryHint: 'Include country code for international numbers',
    phoneFormatHint: 'Format: +41 44 123 45 67'
  },

  // German
  de: {
    modalTitle: 'Neuen Kontakt hinzufügen',
    createContact: 'Kontakt erstellen',
    updateContact: 'Kontakt aktualisieren',
    cancel: 'Abbrechen',
    save: 'Speichern',
    saving: 'Speichern...',
    
    firstName: 'Vorname',
    lastName: 'Nachname',
    email: 'E-Mail',
    phone: 'Telefon',
    company: 'Unternehmen',
    jobTitle: 'Berufsbezeichnung',
    linkedinUrl: 'LinkedIn URL',
    notes: 'Notizen',
    
    required: 'Erforderlich',
    optional: 'Optional',
    addAnother: 'Weitere hinzufügen',
    addEmail: 'E-Mail hinzufügen',
    addPhone: 'Telefon hinzufügen',
    addMeetingId: 'Meeting-ID hinzufügen',
    
    fieldRequired: 'Dieses Feld ist erforderlich',
    invalidEmail: 'Bitte geben Sie eine gültige E-Mail-Adresse ein',
    invalidPhone: 'Bitte geben Sie eine gültige Telefonnummer ein',
    invalidLinkedIn: 'Bitte geben Sie eine gültige LinkedIn URL ein',
    
    gdprTitle: 'Einwilligung zur Datenverarbeitung',
    consentRequired: 'Bitte prüfen und akzeptieren Sie unsere Datenverarbeitungsbedingungen',
    dataProcessingConsent: 'Ich stimme der Verarbeitung meiner Kontaktdaten für CRM-Zwecke zu',
    marketingConsent: 'Ich stimme dem Erhalt von Marketing-Kommunikation zu',
    analyticsConsent: 'Ich stimme der Nutzungsanalyse zur Serviceverbesserung zu',
    privacyPolicy: 'Datenschutzerklärung',
    
    contactCreated: 'Kontakt erfolgreich erstellt',
    contactUpdated: 'Kontakt erfolgreich aktualisiert',
    duplicateDetected: 'Doppelter Kontakt erkannt',
    saveFailed: 'Kontakt konnte nicht gespeichert werden',
    
    phoneCountryHint: 'Ländercode für internationale Nummern angeben',
    phoneFormatHint: 'Format: +49 30 123 456 78'
  },

  // French
  fr: {
    modalTitle: 'Ajouter un nouveau contact',
    createContact: 'Créer le contact',
    updateContact: 'Mettre à jour le contact',
    cancel: 'Annuler',
    save: 'Enregistrer',
    saving: 'Enregistrement...',
    
    firstName: 'Prénom',
    lastName: 'Nom',
    email: 'E-mail',
    phone: 'Téléphone',
    company: 'Entreprise',
    jobTitle: 'Titre du poste',
    linkedinUrl: 'URL LinkedIn',
    notes: 'Notes',
    
    required: 'Obligatoire',
    optional: 'Optionnel',
    addAnother: 'Ajouter un autre',
    addEmail: 'Ajouter un e-mail',
    addPhone: 'Ajouter un téléphone',
    addMeetingId: 'Ajouter un ID de réunion',
    
    fieldRequired: 'Ce champ est obligatoire',
    invalidEmail: 'Veuillez saisir une adresse e-mail valide',
    invalidPhone: 'Veuillez saisir un numéro de téléphone valide',
    invalidLinkedIn: 'Veuillez saisir une URL LinkedIn valide',
    
    gdprTitle: 'Consentement au traitement des données',
    consentRequired: 'Veuillez examiner et accepter nos conditions de traitement des données',
    dataProcessingConsent: 'Je consens au traitement de mes données de contact à des fins CRM',
    marketingConsent: 'Je consens à recevoir des communications marketing',
    analyticsConsent: 'Je consens aux analyses d\'utilisation pour l\'amélioration du service',
    privacyPolicy: 'Politique de confidentialité',
    
    contactCreated: 'Contact créé avec succès',
    contactUpdated: 'Contact mis à jour avec succès',
    duplicateDetected: 'Contact en double détecté',
    saveFailed: 'Échec de l\'enregistrement du contact',
    
    phoneCountryHint: 'Inclure l\'indicatif du pays pour les numéros internationaux',
    phoneFormatHint: 'Format: +33 1 42 34 56 78'
  },

  // Italian
  it: {
    modalTitle: 'Aggiungi nuovo contatto',
    createContact: 'Crea contatto',
    updateContact: 'Aggiorna contatto',
    cancel: 'Annulla',
    save: 'Salva',
    saving: 'Salvataggio...',
    
    firstName: 'Nome',
    lastName: 'Cognome',
    email: 'Email',
    phone: 'Telefono',
    company: 'Azienda',
    jobTitle: 'Titolo professionale',
    linkedinUrl: 'URL LinkedIn',
    notes: 'Note',
    
    required: 'Obbligatorio',
    optional: 'Opzionale',
    addAnother: 'Aggiungi altro',
    addEmail: 'Aggiungi email',
    addPhone: 'Aggiungi telefono',
    addMeetingId: 'Aggiungi ID riunione',
    
    fieldRequired: 'Questo campo è obbligatorio',
    invalidEmail: 'Inserisci un indirizzo email valido',
    invalidPhone: 'Inserisci un numero di telefono valido',
    invalidLinkedIn: 'Inserisci un URL LinkedIn valido',
    
    gdprTitle: 'Consenso al trattamento dei dati',
    consentRequired: 'Si prega di rivedere e accettare i nostri termini di trattamento dei dati',
    dataProcessingConsent: 'Acconsento al trattamento dei miei dati di contatto per scopi CRM',
    marketingConsent: 'Acconsento alla ricezione di comunicazioni di marketing',
    analyticsConsent: 'Acconsento alle analisi di utilizzo per il miglioramento del servizio',
    privacyPolicy: 'Informativa sulla privacy',
    
    contactCreated: 'Contatto creato con successo',
    contactUpdated: 'Contatto aggiornato con successo',
    duplicateDetected: 'Contatto duplicato rilevato',
    saveFailed: 'Impossibile salvare il contatto',
    
    phoneCountryHint: 'Includi il prefisso internazionale per i numeri internazionali',
    phoneFormatHint: 'Formato: +39 06 1234 5678'
  },

  // Spanish
  es: {
    modalTitle: 'Agregar nuevo contacto',
    createContact: 'Crear contacto',
    updateContact: 'Actualizar contacto',
    cancel: 'Cancelar',
    save: 'Guardar',
    saving: 'Guardando...',
    
    firstName: 'Nombre',
    lastName: 'Apellido',
    email: 'Correo electrónico',
    phone: 'Teléfono',
    company: 'Empresa',
    jobTitle: 'Cargo',
    linkedinUrl: 'URL de LinkedIn',
    notes: 'Notas',
    
    required: 'Requerido',
    optional: 'Opcional',
    addAnother: 'Agregar otro',
    addEmail: 'Agregar correo',
    addPhone: 'Agregar teléfono',
    addMeetingId: 'Agregar ID de reunión',
    
    fieldRequired: 'Este campo es requerido',
    invalidEmail: 'Por favor ingrese una dirección de correo válida',
    invalidPhone: 'Por favor ingrese un número de teléfono válido',
    invalidLinkedIn: 'Por favor ingrese una URL de LinkedIn válida',
    
    gdprTitle: 'Consentimiento para el procesamiento de datos',
    consentRequired: 'Por favor revise y acepte nuestros términos de procesamiento de datos',
    dataProcessingConsent: 'Consiento el procesamiento de mis datos de contacto para fines de CRM',
    marketingConsent: 'Consiento recibir comunicaciones de marketing',
    analyticsConsent: 'Consiento el análisis de uso para la mejora del servicio',
    privacyPolicy: 'Política de privacidad',
    
    contactCreated: 'Contacto creado exitosamente',
    contactUpdated: 'Contacto actualizado exitosamente',
    duplicateDetected: 'Contacto duplicado detectado',
    saveFailed: 'Error al guardar el contacto',
    
    phoneCountryHint: 'Incluya el código de país para números internacionales',
    phoneFormatHint: 'Formato: +34 91 123 45 67'
  }
};