import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyLicenseText, classifyHfLicense, classifySpdxId } from './license.mjs';

const MIT = 'MIT License\n\nCopyright (c) 2024 Someone\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software...';
const APACHE = '                                 Apache License\n                           Version 2.0, January 2004\n   http://www.apache.org/licenses/';
const GPL = 'GNU GENERAL PUBLIC LICENSE\nVersion 3, 29 June 2007';
const NC = 'Creative Commons Attribution-NonCommercial 4.0 International Public License. Creative Commons Attribution 4.0';
const USWDS = 'As a work of the United States government, this project is in the public domain within the United States.\nAdditionally, we waive copyright and related rights in the work worldwide through the CC0 1.0 Universal public domain dedication.';

test('accepts permissive licence texts', () => {
  assert.equal(classifyLicenseText(MIT).verdict, 'accept');
  assert.deepEqual(classifyLicenseText(MIT).spdx, ['MIT']);
  assert.equal(classifyLicenseText(APACHE).verdict, 'accept');
  const us = classifyLicenseText(USWDS);
  assert.equal(us.verdict, 'accept');
  assert.ok(us.spdx.includes('CC0-1.0'));
});

test('rejects copyleft, non-commercial, share-alike, restricted', () => {
  assert.equal(classifyLicenseText(GPL).verdict, 'reject');
  assert.equal(classifyLicenseText(NC).verdict, 'reject'); // even though it also contains "Attribution 4.0"
  assert.equal(classifyLicenseText('Creative Commons Attribution-ShareAlike 4.0').verdict, 'reject');
  assert.equal(classifyLicenseText('BigScience OpenRAIL-M License, use restrictions apply').verdict, 'reject');
});

test('MPL-2.0 is accepted even though its text names the GNU licences', () => {
  const MPL = 'Mozilla Public License Version 2.0\n1.12. "Secondary License" means either the GNU General Public License, Version 2.0, the GNU Lesser General Public License, Version 2.1, the GNU Affero General Public License, Version 3.0';
  const r = classifyLicenseText(MPL);
  assert.equal(r.verdict, 'accept');
  assert.deepEqual(r.spdx, ['MPL-2.0']);
  assert.equal(classifyLicenseText(GPL).verdict, 'reject'); // real GPL still rejected
});

test('unknown or empty is never auto-accepted', () => {
  assert.equal(classifyLicenseText('').verdict, 'unknown');
  assert.equal(classifyLicenseText('Copyright 2024 Acme Corp. All rights reserved. Do not copy.').verdict, 'unknown');
});

test('spdx ids and Hugging Face cards', () => {
  assert.equal(classifySpdxId('MIT').verdict, 'accept');
  assert.equal(classifySpdxId('cc-by-nc-4.0').verdict, 'reject');
  assert.equal(classifySpdxId('cc-by-sa-4.0').verdict, 'reject');
  assert.equal(classifySpdxId('other').verdict, 'unknown');
  assert.equal(classifyHfLicense('cc-by-4.0').verdict, 'accept');
  assert.equal(classifyHfLicense(['mit', 'apache-2.0']).verdict, 'accept');
  assert.equal(classifyHfLicense(['mit', 'cc-by-nc-4.0']).verdict, 'reject');
  assert.equal(classifyHfLicense(undefined).verdict, 'unknown');
});
