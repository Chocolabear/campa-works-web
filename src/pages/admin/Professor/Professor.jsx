import { useState, useEffect } from 'react';
import './Professor.css';
import checkedIcon from '../../../assets/icons/check.png';
import uncheckedIcon from '../../../assets/icons/uncheck.png';
import searchIcon from '../../../assets/icons/sear.png';
import axios from 'axios';
import { latestActiveSemester, SEMESTER_LABELS, sortSemestersNewestFirst } from '../../../utils/semester';

const formatPosition = (position) => {
    switch (position) {
        case 'PROFESSOR':
            return '전임 교수';
        case 'INVITED':
            return '초빙 교수';
        case 'CONCURRENT':
            return '겸임 교수';
        case 'VISITING':
            return '방문 교수';
        case 'EMERITUS':
            return '명예 교수';
        default:
            return position || '미등록';
    }
};

const COURSE_TYPE_LABELS = {
    UNDERGRADUATE: '학부',
    GRADUATE: '대학원',
};

const groupHistory = (assignments) => {
    const groups = new Map();
    assignments.forEach((assignment) => {
        const curriculum = assignment.course.course_curriculum.curriculum;
        const year = curriculum.semester.year + curriculum.grade - 1;
        const semester_ = curriculum.semester.semester_;
        const key = `${year}-${semester_}`;
        if (!groups.has(key)) groups.set(key, { key, year, semester_, items: [] });
        groups.get(key).items.push(assignment);
    });
    return sortSemestersNewestFirst([...groups.values()]).map((group) => ({
        ...group,
        items: group.items.sort((a, b) =>
            a.course.course_curriculum.master_course_id.course_name.localeCompare(b.course.course_curriculum.master_course_id.course_name, 'ko') ||
            a.course.section_number - b.course.section_number),
    }));
};

const isBefore = (a, b) =>
    (a.year !== b.year || a.semester_ !== b.semester_) && sortSemestersNewestFirst([a, b])[0] === b;

const POSITION_ORDER = [
    'PROFESSOR',
    'INVITED',
    'CONCURRENT',
    'VISITING',
    'EMERITUS',
];

export default function Professor() {
    const [professorList, setProfessorList] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [sortConfig, setSortConfig] = useState({ key: null, direction: 'asc' });
    const [onlyUnsubmitted, setOnlyUnsubmitted] = useState(false);
    const [selectedRowId, setSelectedRowId] = useState(null);
    const [historyByProfessor, setHistoryByProfessor] = useState({});
    const [historyCutoff, setHistoryCutoff] = useState(null);

        useEffect(() => {
        const fetchProfessors = async () => {
            try {
                const [usersRes, professorsRes] = await Promise.all([
                    axios.get('/api/users', {
                        params: { role: 'PROFESSOR' },
                    }),
                    axios.get('/api/professors'),
                ]);

                const professorsByUserId = new Map(
                    professorsRes.data.map((professor) => [
                        professor.user.id,
                        professor,
                    ]),
                );

                const rows = usersRes.data.map((user) => {
                    const professor = professorsByUserId.get(user.id);

                    return {
                        id: user.id,
                        user,
                        professorId: professor?.id,
                        position: professor?.position,
                        office: professor?.office,
                        hasSubmitted: null,
                    };
                });

                setProfessorList(rows);

                try {
                    const [preferencesRes, semestersRes] = await Promise.all([
                        axios.get('/api/course-preferences'),
                        axios.get('/api/semesters'),
                    ]);

                    const activeSemester = latestActiveSemester(semestersRes.data);
                    setHistoryCutoff(sortSemestersNewestFirst(semestersRes.data.filter((semester) => semester.semester_status === 'ACTIVE')).at(-1) || null);
                    if (!activeSemester) return;

                    const submittedProfessorIds = new Set(
                        preferencesRes.data
                            .filter((preference) => {
                                const curriculum = preference.course.course_curriculum.curriculum;

                                return (
                                    curriculum.semester.year + curriculum.grade - 1 === activeSemester.year &&
                                    curriculum.semester.semester_ === activeSemester.semester_
                                );
                            })
                            .map((preference) => preference.professor.id),
                    );

                    setProfessorList(
                        rows.map((row) => ({
                            ...row,
                            hasSubmitted: submittedProfessorIds.has(row.professorId),
                        })),
                    );
                } catch (error) {
                    console.error('Error fetching preferences:', error);
                }
            } catch (error) {
                console.error('Error fetching professors:', error);
            } finally {
                setLoading(false);
            }
        };

        fetchProfessors();
    }, []);

    if (loading) {
        return <div className="Container">로딩 중...</div>;
    }

    const openHistory = async (row) => {
        setSelectedRowId(row.id);
        const professorId = row.professorId;
        if (!professorId) return;
        const cached = historyByProfessor[professorId];
        if (cached && cached.status !== 'error') return;

        setHistoryByProfessor((prev) => ({ ...prev, [professorId]: { status: 'loading' } }));
        try {
            const { data } = await axios.get('/api/course-assignments', {
                params: { professor_id: professorId },
            });
            setHistoryByProfessor((prev) => ({
                ...prev,
                [professorId]: { status: 'done', groups: groupHistory(data.filter((row) => row.professor.id === professorId)) },
            }));
        } catch (error) {
            console.error('Error fetching professor history:', error);
            setHistoryByProfessor((prev) => ({ ...prev, [professorId]: { status: 'error' } }));
        }
    };

    const closeHistory = () => setSelectedRowId(null);

    const selectedRow = professorList.find((row) => row.id === selectedRowId);
    const selectedHistory = selectedRow?.professorId ? historyByProfessor[selectedRow.professorId] : null;
    const pastGroups = selectedHistory?.groups?.filter((group) => !historyCutoff || isBefore(group, historyCutoff)) || [];

    const handleSort = (key) => {
        setSortConfig((prev) => ({
            key,
            direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc',
        }));
    };

    const sortMark = (key) => {
        if (sortConfig.key !== key) return '↕';
        return sortConfig.direction === 'asc' ? '▲' : '▼';
    };

    const term = searchTerm.trim().toLowerCase();

    const filteredList = professorList.filter((row) => {
        if (onlyUnsubmitted && row.hasSubmitted !== false) return false;
        if (!term) return true;

        return (
            row.user?.username?.toLowerCase().includes(term) ||
            row.user?.email?.toLowerCase().includes(term) ||
            row.office?.toLowerCase().includes(term) ||
            formatPosition(row.position).includes(term)
        );
    });

    const sortedList = [...filteredList];

    if (sortConfig.key === 'name') {
        sortedList.sort((a, b) => (a.user?.username || '').localeCompare(b.user?.username || '', 'ko'));
    } else if (sortConfig.key === 'position') {
        sortedList.sort((a, b) => {
            const positionA = POSITION_ORDER.indexOf(a.position);
            const positionB = POSITION_ORDER.indexOf(b.position);

            return positionA - positionB ||
                (a.user?.username || '').localeCompare(b.user?.username || '', 'ko');
        });
    }

    if (sortConfig.key && sortConfig.direction === 'desc') {
        sortedList.reverse();
    }

    return (
        <div className="Container">
            <div className="Header">
                <div>
                    <h1 className="page_title">교수 현황</h1>
                    <p className="page_subtitle">학과 교수진 정보 및 업무 현황입니다.</p>
                </div>
            </div>

            <div className="filter_row">
                <div className="search_container">
                    <img src={searchIcon} alt="검색 아이콘" className="search_icon_img" />
                    <input
                        type="text"
                        className="search_input"
                        placeholder="검색어를 입력해주세요."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                </div>

                <label className="unsubmitted_toggle">
                    <input
                        type="checkbox"
                        checked={onlyUnsubmitted}
                        onChange={(e) => setOnlyUnsubmitted(e.target.checked)}
                    />
                    선호도 미제출만 보기
                </label>
            </div>

            <div className="table_container">
                <table className="professor_table">
                    <thead>
                        <tr>
                            <th style={{ width: '60px' }}>#</th>
                            <th style={{ width: '25%', cursor: 'pointer' }} onClick={() => handleSort('name')}>
                                교수명 {sortMark('name')}
                            </th>
                            <th style={{ width: '20%', cursor: 'pointer' }} onClick={() => handleSort('position')}>
                                직급 {sortMark('position')}
                            </th>
                            <th style={{ width: '35%' }}>이메일</th>
                            <th style={{ width: '20%' }}>선호도</th>
                        </tr>
                    </thead>
                    <tbody>
                        {sortedList.length > 0 ? (
                            sortedList.map((row, index) => (
                                <tr
                                    key={row.id}
                                    className={`clickable_row ${selectedRowId === row.id ? 'selected' : ''}`}
                                    onClick={() => openHistory(row)}
                                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openHistory(row); } }}
                                    tabIndex={0}
                                >
                                    <td className="col_id">{String(index + 1).padStart(2, '0')}</td>
                                    <td className="col_professor_info">
                                        <div className="col_name">{row.user?.username}</div>
                                        <div className="col_lab">{row.office}</div>
                                    </td>
                                    <td>{formatPosition(row.position)}</td>
                                    <td>{row.user?.email?.replace(/\s*\[at\]\s*/gi, '@')}</td>
                                    <td>
                                        {row.hasSubmitted === null ? (
                                            <span title="활성 학기 또는 선호도 조회 상태를 확인해주세요">—</span>
                                        ) : (
                                            <img
                                                src={row.hasSubmitted ? checkedIcon : uncheckedIcon}
                                                alt={row.hasSubmitted ? '제출 완료' : '미제출'}
                                                className="status_icon_img"
                                            />
                                        )}
                                    </td>
                                </tr>
                            ))
                        ) : (
                            <tr>
                                <td colSpan="5" className="no_data">
                                    {professorList.length > 0 ? '조건에 맞는 교수가 없습니다.' : '등록된 교수 정보가 없습니다.'}
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            {selectedRow && <div className="panel_overlay" onClick={closeHistory} />}
            <aside className={`side_panel ${selectedRow ? 'open' : ''}`} aria-hidden={!selectedRow}>
                {selectedRow && (
                    <>
                        <div className="panel_header">
                            <div>
                                <h2>{selectedRow.user?.username}</h2>
                                <p className="panel_subtitle">
                                    {formatPosition(selectedRow.position)} · {historyCutoff
                                        ? `${historyCutoff.year}년 ${SEMESTER_LABELS[historyCutoff.semester_] || historyCutoff.semester_} 이전 담당 과목`
                                        : '담당 과목 이력'}
                                </p>
                            </div>
                            <button type="button" className="panel_close" onClick={closeHistory} aria-label="닫기">×</button>
                        </div>

                        {!selectedRow.professorId ? (
                            <p className="panel_empty">교수 정보가 등록되지 않아 담당 이력이 없습니다.</p>
                        ) : !selectedHistory || selectedHistory.status === 'loading' ? (
                            <p className="panel_empty">담당 이력을 불러오는 중입니다.</p>
                        ) : selectedHistory.status === 'error' ? (
                            <p className="panel_empty" role="alert">담당 이력을 불러오지 못했습니다. 다시 열면 재시도합니다.</p>
                        ) : pastGroups.length === 0 ? (
                            <p className="panel_empty">이전 학기에 담당했던 과목이 없습니다.</p>
                        ) : (
                            pastGroups.map((group) => (
                                <section key={group.key} className="panel_section">
                                    <h3>{group.year}년 {SEMESTER_LABELS[group.semester_] || group.semester_} ({group.items.length})</h3>
                                    <ul className="item_list">
                                        {group.items.map((assignment) => {
                                            const master = assignment.course.course_curriculum.master_course_id;
                                            return (
                                                <li key={assignment.id}>
                                                    <div>
                                                        <span className="item_name">{master.course_name} {assignment.course.section_number}분반</span>
                                                        <span className="item_meta">
                                                            {COURSE_TYPE_LABELS[master.course_type] || master.course_type} · {master.course_code} · {master.credit}학점
                                                        </span>
                                                    </div>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </section>
                            ))
                        )}
                    </>
                )}
            </aside>
        </div>
    );
}
