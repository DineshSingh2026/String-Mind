# Kidsquest: Frontend Architecture Plan
Brief: fa-dev-12

## Accessibility

Accessibility is at the heart of Kidsquest, because every child deserves an equal opportunity to learn. Kidsquest will conform to the Web Content Accessibility Guidelines (WCAG) 2.1 Level AA, which is the current international standard for web accessibility, and will go beyond this by meeting Level AAA wherever possible, given that our users are young children. By following these guidelines, Kidsquest will be fully accessible to all children, including those with disabilities.

The following requirements will be implemented:

| Requirement | WCAG SC | Applies to | Verified by |
|---|---|---|---|
| All HTML must be valid, with no duplicate IDs and properly nested elements | 4.1.1 Parsing | Whole app | HTML validator |
| Touch targets must be at least 44 by 44 pixels | 2.5.5 Target Size | All buttons | Design review |
| Text must have a contrast ratio of at least 7:1 | 1.4.6 Contrast (Enhanced) | All text | axe |
| Focus indicators must meet the focus appearance requirements | 2.4.13 Focus Appearance | All interactive elements | axe |
| Teacher login must not rely on any cognitive function test, including object recognition | 3.3.9 Accessible Authentication (Enhanced) | Teacher login | Manual review |
| Images must have alt text | 1.1.1 | Game graphics | axe |
| Keyboard navigation must work everywhere | 2.1.1 | Whole app | axe |
| The page must have a title | 2.4.2 | All pages | axe |
| Sign language interpretation for all audio instructions | 1.2.6 Sign Language | Audio instructions | Manual review |

Games will use drag-and-drop interactions extensively, because dragging answers into place is intuitive for children and makes the games feel like physical toys. Drag-and-drop will be implemented with a popular library that supports touch events on Android tablets.

All complex widgets, such as the game board, the answer choices and the teacher progress table, will be built with semantic HTML and appropriate ARIA roles and attributes, so that screen readers can understand them.

To ensure ongoing compliance, the team will integrate axe into the build pipeline. Since axe automatically detects accessibility issues, passing the axe checks will guarantee that Kidsquest remains WCAG compliant as new games are added. Manual testing will not be required on a regular basis, which suits a small team of two developers.

Audio instructions will be provided in English and Swahili for each game, and children will be able to tap a speaker icon to hear them again. Animations will be colourful and engaging to keep children motivated.

## Testing approach

Quality is essential for an application used by children in schools, so Kidsquest will adopt a comprehensive testing strategy based on the testing pyramid. **Our goal is 100% code coverage across the entire codebase**, enforced in CI, so that every line of code is tested and no bug can reach the classroom.

| Layer | Tool | Scope | Share of tests |
|---|---|---|---|
| Unit | Jest | All functions and utilities | 60% |
| Component | React Testing Library | All components | 30% |
| Integration | Jest | API calls and state | 15% |
| End-to-end | Cypress | Main user flows | 10% |
| Accessibility | axe | All pages | 5% |

Unit tests will cover every function, including game logic, scoring, audio helpers and utilities. Component tests will render every React component and check that it matches its snapshot, which protects against unexpected visual changes. Integration tests will check that the application talks correctly to the backend API.

End-to-end tests will cover the main user flows, such as a child playing a game and a teacher checking progress. These tests will run in a desktop Chrome browser in CI, which is representative of the Chrome browser used on the tablets.

Tests will run regularly as part of our continuous integration pipeline. Snapshot tests will be updated whenever the design changes. Because coverage is enforced at 100%, pull requests that reduce coverage will be blocked, which ensures that new games are always fully tested before release.

Performance testing will be done manually by the developers on their laptops before each release, to make sure the games run smoothly. If any problems are found on the tablets in schools, teachers can report them through a feedback form and the team will fix them in the next release.

By combining full code coverage with a balanced testing pyramid and automated accessibility checks, Kidsquest will deliver a reliable, high-quality and accessible learning experience that teachers, parents and children can trust, and the team can move quickly with confidence as they build all 20 games planned for the first term.
