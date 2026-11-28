/**
 * A naming convention is a list of fields joined by a separator, e.g.
 *   PRJ01-ABC-ZZ-01-DR-A-0001
 * Each field has a length range, a character set and, optionally, a list of allowed codes.
 */

export type Charset = 'letters' | 'digits' | 'alphanumeric';

export interface Field {
  /** Short key, used in reports and exports. */
  key: string;
  /** Human label, e.g. "Originator". */
  label: string;
  minLength: number;
  maxLength: number;
  charset: Charset;
  /** Allowed codes. Empty = any value that matches length and charset. */
  codes: { code: string; meaning?: string }[];
  /** Optional fields may be left out only at the end of the name. */
  optional?: boolean;
}

export interface Convention {
  name: string;
  separator: string;
  fields: Field[];
  /** Upper-case only (ISO 19650 practice). */
  upperCase: boolean;
  /**
   * What may follow the document number, separated by the same separator or by `_` / space, e.g. a revision
   * "P01" or "C02". Empty = nothing may follow.
   */
  suffixPattern: string;
  suffixLabel: string;
}

const code = (c: string, meaning?: string) => ({ code: c, meaning });

/**
 * ISO 19650-2 with UK National Annex codes for Type (form) and Role (discipline). These are the published
 * UK NA defaults; most projects add or remove codes, so every list stays editable in the app.
 */
export const ISO19650_UK: Convention = {
  name: 'ISO 19650 (UK National Annex)',
  separator: '-',
  upperCase: true,
  suffixPattern: '^(?:[PCA]\\d{2}(?:\\.\\d+)?)$',
  suffixLabel: 'Revision (e.g. P01, C02)',
  fields: [
    { key: 'project', label: 'Project', minLength: 2, maxLength: 6, charset: 'alphanumeric', codes: [] },
    { key: 'originator', label: 'Originator', minLength: 3, maxLength: 6, charset: 'alphanumeric', codes: [] },
    { key: 'volume', label: 'Volume / system', minLength: 1, maxLength: 2, charset: 'alphanumeric', codes: [] },
    { key: 'level', label: 'Level / location', minLength: 2, maxLength: 2, charset: 'alphanumeric', codes: [] },
    {
      key: 'type',
      label: 'Type',
      minLength: 2,
      maxLength: 2,
      charset: 'alphanumeric',
      codes: [
        code('AF', 'Animation file'), code('BQ', 'Bill of quantities'), code('CA', 'Calculations'), code('CM', 'Combined model'),
        code('CO', 'Correspondence'), code('CP', 'Cost plan'), code('CR', 'Clash rendition'), code('DB', 'Database'),
        code('DR', 'Drawing'), code('FN', 'File note'), code('HS', 'Health and safety'), code('IE', 'Information exchange file'),
        code('M2', '2D model'), code('M3', '3D model'), code('MI', 'Minutes / action notes'), code('MR', 'Model rendition'),
        code('MS', 'Method statement'), code('PP', 'Presentation'), code('PR', 'Programme'), code('RD', 'Room data sheet'),
        code('RI', 'Request for information'), code('RP', 'Report'), code('SA', 'Schedule of accommodation'), code('SH', 'Schedule'),
        code('SN', 'Snagging list'), code('SP', 'Specification'), code('SU', 'Survey'), code('VS', 'Visualisation'),
      ],
    },
    {
      key: 'role',
      label: 'Role',
      minLength: 1,
      maxLength: 2,
      charset: 'letters',
      codes: [
        code('A', 'Architect'), code('B', 'Building surveyor'), code('C', 'Civil engineer'), code('D', 'Drainage, highways engineer'),
        code('E', 'Electrical engineer'), code('F', 'Facilities manager'), code('G', 'Geographical and land surveyor'), code('H', 'Heating and ventilation designer'),
        code('I', 'Interior designer'), code('K', 'Client'), code('L', 'Landscape architect'), code('M', 'Mechanical engineer'),
        code('P', 'Public health engineer'), code('Q', 'Quantity surveyor'), code('S', 'Structural engineer'), code('T', 'Town and country planner'),
        code('W', 'Contractor'), code('X', 'Subcontractor'), code('Y', 'Specialist designer'), code('Z', 'General (non-disciplinary)'),
      ],
    },
    { key: 'number', label: 'Number', minLength: 4, maxLength: 6, charset: 'digits', codes: [] },
  ],
};

/** A shorter contractor-style convention common on GCC projects: PROJECT-DISCIPLINE-TYPE-NUMBER. */
export const SIMPLE_GCC: Convention = {
  name: 'Contractor style (PROJECT-DISC-TYPE-NUMBER)',
  separator: '-',
  upperCase: true,
  suffixPattern: '^(?:R(?:EV)?\\d{1,2}|[A-Z]\\d?|\\d{2})$',
  suffixLabel: 'Revision (e.g. R00, REV01, A, 00)',
  fields: [
    { key: 'project', label: 'Project', minLength: 3, maxLength: 8, charset: 'alphanumeric', codes: [] },
    {
      key: 'discipline', label: 'Discipline', minLength: 2, maxLength: 3, charset: 'letters',
      codes: [code('AR', 'Architectural'), code('ST', 'Structural'), code('ME', 'MEP'), code('EL', 'Electrical'), code('PL', 'Plumbing'), code('HV', 'HVAC'), code('CV', 'Civil'), code('LS', 'Landscape'), code('GN', 'General'), code('FP', 'Fire protection'), code('ID', 'Interior design')],
    },
    {
      key: 'type', label: 'Type', minLength: 2, maxLength: 3, charset: 'letters',
      codes: [code('DWG', 'Drawing'), code('SD', 'Shop drawing'), code('MS', 'Method statement'), code('MAT', 'Material submittal'), code('RFI', 'Request for information'), code('NCR', 'Non-conformance report'), code('WIR', 'Work inspection request'), code('MIR', 'Material inspection request'), code('LTR', 'Letter'), code('MOM', 'Minutes of meeting'), code('RPT', 'Report'), code('TRN', 'Transmittal')],
    },
    { key: 'number', label: 'Number', minLength: 3, maxLength: 5, charset: 'digits', codes: [] },
  ],
};

export const PRESETS: Convention[] = [ISO19650_UK, SIMPLE_GCC];
