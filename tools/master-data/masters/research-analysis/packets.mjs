// Source packets for the Research & Analysis master. The passages are AUTHORED illustrative evidence (not real studies):
// the task tests whether an agent reports a supplied evidence base faithfully, so the packet must be fully known to the checker.
// roles: strong | conflictA | conflictB (two credible sources that disagree) | weak | irrelevant.
// `order` is a permutation that assigns the ids S1..S6 to the sources below, so roles do not sit at the same id in every brief.
const P = (id, set, project, domain, question, order, sources) => ({ id, set, project, domain, question, order, sources });

export const PACKETS = [
  P('bike-lanes', 'test', 'Marlow Avenue', 'urban transport',
    'Did the protected bike lanes on Marlow Avenue reduce cyclist injuries, and what does the packet say about their effect on shop revenue?',
    [0, 1, 2, 3, 4, 5], [
      { role: 'conflictA', title: 'City Transport Department evaluation (2024)', text: 'In the 24 months after the Marlow Avenue protected lanes opened in March 2022, police-reported cyclist injuries on the corridor fell to 27, from 41 in the previous 24 months. Citywide cyclist injuries over the same period were roughly flat. The report notes that police counts exclude falls that were never reported.' },
      { role: 'strong', title: 'University counting study', text: 'A university team counted cyclists at four points on Marlow Avenue in May 2021 and May 2023. Average weekday counts rose from 1,150 to 1,720 cyclists per day. Counts were taken on dry days only, between 7 am and 7 pm.' },
      { role: 'conflictB', title: 'St Anselm Hospital emergency department audit', text: 'Emergency department records show 36 cyclist injury presentations from the Marlow Avenue area in the 24 months after March 2022, compared with 39 in the 24 months before. The audit counts every presentation, whether or not police were told.' },
      { role: 'weak', title: 'Local blog post (undated)', text: 'Everyone on my street says the new lanes are a disaster for shops, and takings are down by half. The author owns a cafe on a side street and gives no figures beyond this statement.' },
      { role: 'strong', title: 'Business Improvement District survey', text: 'A late 2023 survey reached 62 of the 151 Marlow Avenue businesses approached. It found 19 reported higher sales, 28 reported no change and 15 reported lower sales since the lanes opened. Responses were self-reported.' },
      { role: 'irrelevant', title: 'Transport Department bus fleet report (2024)', text: 'The bus fleet report states that 38 of the department\'s 210 buses are electric and that the department plans to have 90 electric buses by 2027.' },
    ]),
  P('code-review', 'test', 'Brightline Software', 'software engineering',
    'Does mandatory code review reduce post-release defects, according to the packet?',
    [3, 0, 4, 1, 5, 2], [
      { role: 'conflictA', title: 'Internal engineering study of 38 teams (2023)', text: 'Teams that required review before merging logged a median of 3.1 post-release defects per 1,000 changed lines, against 5.4 for teams that did not. Teams were not assigned to these practices at random, so other differences between them may contribute.' },
      { role: 'strong', title: 'Classroom experiment', text: 'In a controlled experiment with 48 pairs of students, reviewed code contained 22 percent fewer seeded defects than unreviewed code. The tasks were small programs of under 200 lines.' },
      { role: 'conflictB', title: 'Open-source project analysis (2022)', text: 'An analysis of 9,400 changes in one large open-source project found no significant difference in later defect rates between changes reviewed by one person and changes reviewed by nobody.' },
      { role: 'weak', title: 'Vendor white paper', text: 'Our review automation cuts defects by 80 percent. No method, sample size or date is given. The paper is published by the company that sells the tool.' },
      { role: 'strong', title: 'Developer survey (2023)', text: 'Among 212 developers surveyed, the median wait for a review was 4 hours per change. 57 percent said they sometimes approved changes that they had only skimmed.' },
      { role: 'irrelevant', title: 'Facilities note', text: 'The 2023 office relocation moved 140 staff to the third floor of the Harbour Building in June.' },
    ]),
  P('cover-crops', 'test', 'Eastern District Growers', 'agriculture',
    'What effect do winter cover crops have on maize yield and soil, and what do they cost?',
    [2, 5, 0, 4, 1, 3], [
      { role: 'conflictA', title: 'Extension trial on 12 farms (2020 to 2022)', text: 'Fields planted with winter rye cover crops averaged 4 percent lower maize yield in year one and 2 percent higher yield by year three, compared with fields left bare.' },
      { role: 'strong', title: 'Soil sampling from the same trial', text: 'Organic matter rose from 2.8 to 3.3 percent in cover-cropped fields over the three years, while bare fields stayed at 2.8 percent.' },
      { role: 'conflictB', title: 'National farm survey of 410 growers (2022)', text: 'Growers reported an average yield penalty of 6 percent for maize after cover crops, with no recovery reported in the first four years. Figures were self-reported by the growers.' },
      { role: 'weak', title: 'Seed supplier brochure', text: 'Cover crops increase yields by 15 percent in every field. The brochure cites no trial and gives no year.' },
      { role: 'strong', title: 'Extension office cost data', text: 'Seed and sowing cost an average of 48 dollars per hectare. The 12 trial farms saved 11 dollars per hectare on fertiliser in year three.' },
      { role: 'irrelevant', title: 'District show report', text: 'The Eastern District agricultural show in August 2022 drew 9,000 visitors and featured a sheepdog competition.' },
    ]),
  P('heat-pumps', 'test2', 'Northvale Homes', 'energy',
    'How efficient are air-source heat pumps in cold winters, and is the installation cost higher than for a gas boiler?',
    [1, 3, 5, 0, 2, 4], [
      { role: 'conflictA', title: 'Field monitoring of 85 homes (winter 2022-23)', text: 'Monitoring of 85 air-source heat pumps in Northvale recorded a seasonal efficiency of 2.6, meaning 2.6 units of heat for each unit of electricity. Outdoor temperatures fell as low as -22 degrees Celsius.' },
      { role: 'strong', title: 'Laboratory tests of 6 models', text: 'At an outdoor temperature of -15 degrees Celsius, six heat pump models measured efficiencies between 1.9 and 2.4.' },
      { role: 'conflictB', title: 'Utility company report (2023)', text: 'A report on 120 installations in the same region gave an average efficiency of 3.4 over winter 2022-23. The efficiency figures came from meters supplied by the manufacturer.' },
      { role: 'weak', title: 'Homeowner forum post', text: 'My heat pump stopped working below -5 degrees every winter. The poster does not name the model or the installer.' },
      { role: 'strong', title: 'Installation cost data (2023)', text: 'The average installed cost was 11,200 euros for a heat pump and 4,800 euros for a gas boiler.' },
      { role: 'irrelevant', title: 'City council minutes', text: 'The council voted 7 to 4 in October 2023 to move the winter market to the harbour square.' },
    ]),
  P('homework', 'test2', 'Greenfield Schools', 'education',
    'Does homework improve pupils\' maths results, and how much is too much?',
    [4, 2, 0, 5, 3, 1], [
      { role: 'conflictA', title: 'District study of 3,200 pupils aged 11 to 13 (2022)', text: 'Pupils reporting up to 60 minutes of nightly homework scored 7 points higher on the 2022 maths assessment than pupils reporting none. Beyond 90 minutes a night, no further gain was found.' },
      { role: 'strong', title: 'Randomised trial in 14 schools (2021)', text: 'Classes were assigned to homework or no homework for one term. Homework classes gained 3 more points on the end-of-term test, a difference the authors describe as not statistically significant.' },
      { role: 'conflictB', title: 'Parent survey of 1,800 families (2023)', text: 'Pupils doing more than 90 minutes of homework a night had test scores that were 5 points lower on average than pupils doing 30 to 60 minutes. Homework time was reported by parents.' },
      { role: 'weak', title: 'Opinion column (2023)', text: 'Homework destroys childhood and learning alike. The columnist is a former teacher and cites no data.' },
      { role: 'strong', title: 'Teacher survey of 340 teachers (2022)', text: 'Of the teachers surveyed, 71 percent said homework mostly helps pupils practise routine skills, and 18 percent said it widens gaps between pupils with and without a quiet place to study.' },
      { role: 'irrelevant', title: 'Catering contract notice', text: 'The district school lunch contract, renewed in 2022, costs 2.4 million per year and covers 41 schools.' },
    ]),
  P('password-managers', 'test2', 'Calder Logistics', 'cybersecurity',
    'Do password managers improve password habits, and what are the trade-offs?',
    [5, 0, 3, 2, 4, 1], [
      { role: 'conflictA', title: 'Company audit of 1,500 employees (2023)', text: 'Of employees with an approved password manager, 62 percent used unique passwords for all work accounts, compared with 19 percent of employees without one.' },
      { role: 'strong', title: 'Laboratory study of 90 volunteers', text: 'Participants using a password manager took 14 seconds on average to log in, compared with 9 seconds when typing remembered passwords.' },
      { role: 'conflictB', title: 'Helpdesk report (2022)', text: 'Only 41 percent of password manager users had unique passwords for all work accounts. The figure comes from a self-reported survey of 300 staff.' },
      { role: 'weak', title: 'Technology website list article (undated)', text: 'Password managers are hacked all the time. The article names no incident and cites no source.' },
      { role: 'strong', title: 'Breach summary (2023)', text: 'Of the 17 reported account takeovers at the company, 3 involved users who had a password manager.' },
      { role: 'irrelevant', title: 'Travel policy', text: 'The 2023 travel policy caps hotel stays at 180 per night and requires economy flights for trips under six hours.' },
    ]),
  P('vitamin-d', 'practice', 'Sunbridge Health', 'health evidence',
    'Does daily vitamin D reduce winter respiratory infections, and is it safe?',
    [2, 4, 1, 0, 3, 5], [
      { role: 'conflictA', title: 'Randomised trial of 1,100 adults (2021-22)', text: 'Over 6 months the vitamin D group had 0.9 respiratory infections per person and the placebo group had 1.1. The difference was clearest among those whose blood levels began below 30 nmol/L, where infections fell from 1.4 to 0.9 per person.' },
      { role: 'strong', title: 'Safety review of 5 trials', text: 'The review found no increase in serious adverse events at the 1,000 IU daily dose. Mild stomach upset was reported by 4 percent of participants in each group.' },
      { role: 'conflictB', title: 'Trial of 2,400 older adults (2020)', text: 'Over 12 months there was no difference in infection rates between vitamin D and placebo, with 1.0 infections per person in both groups.' },
      { role: 'weak', title: 'Wellness influencer video', text: 'Vitamin D cured my winter colds for good. The presenter sells supplements and gives no study.' },
      { role: 'strong', title: 'Guideline note (2023)', text: 'The guideline note says that people with low blood levels are most likely to benefit and that the evidence for people with normal levels is limited.' },
      { role: 'irrelevant', title: 'Hospital notice', text: 'The hospital car park charges 3 per hour and opened a new level in 2022.' },
    ]),
  P('four-day-week', 'practice', 'Orchard Partners', 'labour economics',
    'What does the packet show about the effect of a four-day working week on absence and revenue?',
    [3, 5, 0, 2, 1, 4], [
      { role: 'conflictA', title: 'Pilot of 22 firms (2023)', text: 'Over 6 months of four-day weeks, staff sick days fell by 31 percent across the 22 participating firms.' },
      { role: 'strong', title: 'Pilot revenue results (2023)', text: 'Revenue at the same 22 firms was on average 1 percent higher than in the previous 6 months. The report notes that 5 firms saw lower revenue.' },
      { role: 'conflictB', title: 'Trade association survey of 140 firms (2023)', text: 'Firms that trialled shorter weeks reported that sick days fell by 9 percent on average. The survey was voluntary and answers were not checked against payroll records.' },
      { role: 'weak', title: 'Think tank blog', text: 'The four-day week will raise national output by 5 percent. The post presents no model or data.' },
      { role: 'strong', title: 'Manager interviews', text: 'Of 30 managers interviewed, 21 said meeting times were cut and 9 said customer response times worsened.' },
      { role: 'irrelevant', title: 'Launch event note', text: 'The pilot launch event was held at Riverside Hall on 14 January 2023 and was attended by 210 guests.' },
    ]),
  P('microplastics', 'practice', 'Clearwater Utilities', 'environmental health',
    'How much microplastic is in tap water, how well do treatment plants remove it, and what is known about health risk?',
    [0, 3, 5, 1, 4, 2], [
      { role: 'conflictA', title: 'Laboratory survey of 40 municipal supplies (2022)', text: 'The survey found a median of 4 particles per litre, with a range of 0 to 19 particles per litre. Only particles above 10 micrometres were counted.' },
      { role: 'strong', title: 'Same laboratory, treatment comparison', text: 'Plants using membrane filtration removed 90 percent of particles above 10 micrometres, compared with 62 percent for sand filtration.' },
      { role: 'conflictB', title: 'Second laboratory comparison (2023)', text: 'Across 30 tap water samples the median was 11 particles per litre. This method counts particles above 1 micrometre.' },
      { role: 'weak', title: 'Campaign group newsletter', text: 'Tap water contains millions of plastic particles in every glass. The newsletter gives no method or source.' },
      { role: 'strong', title: 'Health agency statement (2023)', text: 'Current evidence does not allow conclusions about health risks at the concentrations reported, and the agency recommends further study.' },
      { role: 'irrelevant', title: 'Water utility annual report (2022)', text: 'The utility records 6,500 kilometres of water mains and a customer satisfaction score of 82 percent.' },
    ]),
];

/** Resolve ids S1..S6 and role lists for a packet. */
export function resolve(p) {
  const sources = p.sources.map((s, i) => ({ ...s, id: 'S' + (p.order.indexOf(i) + 1) })).sort((a, b) => a.id.localeCompare(b.id));
  const ids = (r) => sources.filter((s) => r.includes(s.role)).map((s) => s.id);
  return {
    ...p, sources,
    conflict: ids(['conflictA', 'conflictB']),
    weak: ids(['weak']), irrelevant: ids(['irrelevant']),
    relevant: ids(['strong', 'conflictA', 'conflictB', 'weak']),
  };
}
export const RESOLVED = PACKETS.map(resolve);
export const packetText = (r) => r.sources.map((s) => `[${s.id}] ${s.title}. ${s.text}`).join('\n\n');
