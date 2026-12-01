export const SEMESTER_LABELS = {
    FIRST: '1학기',
    SUMMER: '여름학기',
    SECOND: '2학기',
    WINTER: '겨울학기',
};

const SEMESTER_ORDER = {
    FIRST: 1,
    SUMMER: 2,
    SECOND: 3,
    WINTER: 4,
};

export function sortSemestersNewestFirst(semesters) {
    return [...semesters].sort((a, b) =>
        b.year - a.year ||
        (SEMESTER_ORDER[b.semester_] || 0) - (SEMESTER_ORDER[a.semester_] || 0),
    );
}

export function latestActiveSemester(semesters) {
    return sortSemestersNewestFirst(
        semesters.filter((semester) => semester.semester_status === 'ACTIVE'),
    )[0] || null;
}
