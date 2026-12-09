export const primaryOrganization = 'Sample Cedar Commercial Interiors';
export const secondaryOrganization = 'Sample Harbor Field Services';
export const walkthroughTitle = 'Fictional workspace walkthrough';

export const accountDetails = {
  owner: {
    email: 'sample-owner@example.test',
    displayName: 'Rowan Blake',
    organizationName: 'Sample Cedar Interiors',
  },
  admin: {
    email: 'sample-admin@example.test',
    displayName: 'Morgan Ellis',
    organizationName: secondaryOrganization,
  },
  member: {
    email: 'sample-member@example.test',
    displayName: 'Jamie Vale',
    organizationName: 'Sample Personal Workspace',
  },
};

export const namedCompanies = [
  ['Maple & Finch Studio', 'maple-finch'],
  ['Juniper Civic Library', 'juniper-library'],
  ['Larch House Hotel', 'larch-house'],
  ['Bracken Design Collective', 'bracken-design'],
  ['Stonebridge Learning Centre', 'stonebridge-learning'],
  ['Bluewater Distribution', 'bluewater-distribution'],
];

const districts = [
  'Alder Grove',
  'Ashfield',
  'Birch Crossing',
  'Fern Valley',
  'Glenwood',
  'Northwick',
  'Pine Haven',
  'Willow Point',
];
const industries = [
  'Accounting',
  'Community Centre',
  'Design Office',
  'Learning Centre',
  'Property Management',
  'Workshop',
];

export const regionalCompanies = districts.flatMap((district) =>
  industries.map((industry) => `${district} ${industry}`),
);

export const contactNames = [
  'Avery Quinn',
  'Parker Shaw',
  'Reese Lane',
  'Sage Rivers',
  'Cameron Vale',
  'Jordan Wells',
  'Taylor Reed',
  'Drew Finch',
  'Skyler Ash',
  'Casey Stone',
];

export const leadScenarios = [
  ['Maple & Finch office fit-out', 0, 'QUALIFIED', 'Site visit'],
  ['Juniper reading-room shelving', 1, 'CONTACTED', 'Referral'],
  ['Larch House reception refresh', 2, 'NEW', 'Website enquiry'],
  ['Bracken workshop storage', 3, 'QUALIFIED', 'Trade event'],
  ['Stonebridge training suite', 4, 'CONTACTED', 'Referral'],
  ['Bluewater dispatch furniture', 5, 'NEW', 'Partner introduction'],
  ['Juniper east-wing refurbishment', 1, 'LOST', 'Site visit'],
  ['Bracken planning-room expansion', 3, 'NEW', 'Website enquiry'],
];

export const dealScenarios = [
  ['Maple & Finch studio expansion', 0, 'Proposal', 'USD', '18750.00', 18],
  ['Juniper library furniture', 1, 'Qualified', 'EUR', '9600.50', 27],
  ['Larch House lobby refresh', 2, 'Prospecting', 'GBP', '8250.00', 42],
  ['Bracken acoustic partitions', 3, 'Won', 'JPY', '480000', -3],
  ['Stonebridge seminar suite', 4, 'Lost', 'EUR', '4200.00', -6],
  ['Bluewater control-room desks', 5, 'Won', 'USD', '21500.75', -5],
  ['Maple & Finch prototype furniture', 0, 'Qualified', 'BDT', '325000.00', 21],
  ['Juniper staff workspace survey', 1, 'Prospecting', 'GBP', '1750.00', 35],
  ['Larch House back-office layout', 2, 'Proposal', 'EUR', '2700.25', 13],
  ['Bracken workshop storage', 3, 'Qualified', 'JPY', '185000', 29],
];

export const firstNote =
  'The customer confirmed the finish samples and asked for a written quotation.\n' +
  'Action: Send the revised quotation by DATE.\n' +
  'Action: Call back the warehouse tomorrow.\n' +
  'We will schedule a site walk once the facility team confirms availability.';

export const supportedStageNames = [
  'Prospecting',
  'Qualified',
  'Proposal',
  'Won',
  'Lost',
];
