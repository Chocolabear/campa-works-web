import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import './Semester.css';

const SEMESTER_LABELS = {
    FIRST: '1학기',
    SUMMER: '여름학기',
    SECOND: '2학기',
    WINTER: '겨울학기'
};

const STATUS_LABELS = {
    ACTIVE: '활성',
    INACTIVE: '비활성',
};

const SEMESTER_ORDER = {
    FIRST: 4,
    SUMMER: 3,
    SECOND: 2,
    WINTER: 1,
};

const sortSemesters = (semesters) => [...semesters].sort((a, b) => {
    const byYear = b.year - a.year;
    if (byYear !== 0) return byYear;
    const aOrder = SEMESTER_ORDER[a.semester_] || Number.MAX_SAFE_INTEGER;
    const bOrder = SEMESTER_ORDER[b.semester_] || Number.MAX_SAFE_INTEGER;
    return aOrder - bOrder;
});

export default function Semester() {
    const [semesters, setSemesters] = useState([]);
    const [loading, setLoading] = useState(true);
    const [savingId, setSavingId] = useState(null);
    const [deletingId, setDeletingId] = useState(null);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [statusSort, setStatusSort] = useState(null);
    const [addOpen, setAddOpen] = useState(false);
    const [addBusy, setAddBusy] = useState(false);
    const [addError, setAddError] = useState('');
    const [newSemester, setNewSemester] = useState({
        year: String(new Date().getFullYear()),
        semester_: 'FIRST',
    });

    const loadSemesters = useCallback(async () => {
        const { data } = await axios.get('/api/semesters');
        setSemesters(sortSemesters(data));
    }, []);

    useEffect(() => {
        const fetchSemesters = async () => {
            try {
                await loadSemesters();
            } catch (requestError) {
                setError(requestError.response?.data?.detail || '학기 정보를 불러오지 못했습니다.');
            } finally {
                setLoading(false);
            }
        };

        fetchSemesters();
    }, [loadSemesters]);

    const updateStatus = async (semester, nextStatus) => {
        if (savingId !== null || deletingId !== null || semester.semester_status === nextStatus) return;

        setSavingId(semester.id);
        setError('');
        setMessage('');

        try {
            await axios.patch(`/api/semesters/${semester.id}`, { semester_status: nextStatus });
            await loadSemesters();
            setMessage(`${semester.year}년 ${SEMESTER_LABELS[semester.semester_] || semester.semester_} 상태를 ${STATUS_LABELS[nextStatus]}으로 변경했습니다.`);
        } catch (requestError) {
            try {
                await loadSemesters();
            } catch {
                // Keep the existing list if refreshing also fails.
            }
            setError(requestError.response?.data?.detail || requestError.response?.data?.message || '상태 변경에 실패했습니다. 다시 시도해주세요.');
        } finally {
            setSavingId(null);
        }
    };

    const deleteSemester = async (semester) => {
        if (savingId !== null || deletingId !== null) return;

        setError('');
        setMessage('');
        setDeletingId(semester.id);

        try {
            const { data: preferences } = await axios.get('/api/course-preferences');
            const hasPreferences = preferences.some((preference) => {
                const curriculum = preference.course?.course_curriculum?.curriculum;
                if (!curriculum?.semester) return false;

                return (
                    curriculum.semester.year + curriculum.grade - 1 === semester.year &&
                    curriculum.semester.semester_ === semester.semester_
                );
            });
            const hasRisk = semester.semester_status === 'ACTIVE' || hasPreferences;
            const label = `${semester.year}년 ${SEMESTER_LABELS[semester.semester_] || semester.semester_}`;

            if (!window.confirm(`${label} 학기를 삭제하시겠습니까?`)) return;

            if (hasRisk) {
                const reasons = [
                    semester.semester_status === 'ACTIVE' && '현재 활성 상태',
                    hasPreferences && '교수 선호도 조사 응답이 등록된 상태',
                ].filter(Boolean).join('이며 ');

                if (!window.confirm(`${label} 학기는 ${reasons}입니다. 관련 데이터에 영향을 줄 수 있습니다. 정말 삭제하시겠습니까?`)) return;
            }

            await axios.delete(`/api/semesters/${semester.id}`);
            await loadSemesters();
            setMessage(`${label} 학기를 삭제했습니다.`);
        } catch (requestError) {
            setError(requestError.response?.data?.detail || requestError.response?.data?.message || '학기 삭제에 실패했습니다.');
        } finally {
            setDeletingId(null);
        }
    };

    const addSemester = async (event) => {
        event.preventDefault();
        if (addBusy) return;

        const year = Number(newSemester.year);
        if (!Number.isInteger(year) || year < 1) {
            setAddError('올바른 년도를 입력해주세요.');
            return;
        }

        setAddBusy(true);
        setAddError('');

        try {
            const { data: existing } = await axios.get('/api/semesters', {
                params: { year, semester_: newSemester.semester_ },
            });
            const matches = Array.isArray(existing)
                ? existing
                : existing ? [existing] : [];

            if (matches.some((item) =>
                Number(item.year) === year && item.semester_ === newSemester.semester_,
            )) {
                setAddError('동일한 년도와 학기의 정보가 이미 등록되어 있습니다.');
                return;
            }

            await axios.post('/api/semesters', {
                year,
                semester_: newSemester.semester_,
                semester_status: 'INACTIVE',
            });
            await loadSemesters();
            setAddOpen(false);
            setMessage(`${year}년 ${SEMESTER_LABELS[newSemester.semester_]}를 추가했습니다.`);
            setNewSemester((previous) => ({ ...previous, semester_: 'FIRST' }));
        } catch (requestError) {
            if (requestError.response?.status === 409) {
                setAddError('동일한 년도와 학기가 이미 등록되어 있습니다.');
            } else {
                setAddError(requestError.response?.data?.detail || requestError.response?.data?.message || '학기를 추가하지 못했습니다.');
            }
        } finally {
            setAddBusy(false);
        }
    };

    const sortedSemesters = sortSemesters(semesters);
    if (statusSort) {
        const activeRank = statusSort === 'ACTIVE_FIRST' ? 0 : 1;
        const inactiveRank = 1 - activeRank;
        sortedSemesters.sort((a, b) => {
            const aRank = a.semester_status === 'ACTIVE' ? activeRank : inactiveRank;
            const bRank = b.semester_status === 'ACTIVE' ? activeRank : inactiveRank;
            return aRank - bRank;
        });
    }

    return (
        <section className="semester-page">
            <header className="semester-page-header">
                <div>
                    <h1 className="page_title">학기 관리</h1>
                    <p className="page_subtitle">학년도별 학기 상태를 관리하는 페이지입니다.</p>
                </div>
                <button
                    className="semester-add-button"
                    type="button"
                    onClick={() => {
                        setAddError('');
                        setAddOpen(true);
                    }}
                >
                    + 학기 추가
                </button>
            </header>

            {error && <p className="semester-feedback semester-feedback-error" role="alert">{error}</p>}
            {message && <p className="semester-feedback" role="status">{message}</p>}

            <div className="semester-table-wrap">
                <table className="semester-table">
                    <thead>
                        <tr>
                            <th scope="col">년도</th>
                            <th scope="col">학기</th>
                            <th
                                scope="col"
                                aria-sort={statusSort === 'ACTIVE_FIRST' ? 'ascending' : statusSort === 'INACTIVE_FIRST' ? 'descending' : 'none'}
                            >
                                <button
                                    className="semester-sort-button"
                                    type="button"
                                    onClick={() => setStatusSort((current) => current === 'ACTIVE_FIRST' ? 'INACTIVE_FIRST' : 'ACTIVE_FIRST')}
                                    aria-label={`상태 정렬: ${statusSort === 'ACTIVE_FIRST' ? '활성 우선' : statusSort === 'INACTIVE_FIRST' ? '비활성 우선' : '미정렬'}. 클릭하여 순서 변경`}
                                >
                                    상태 <span aria-hidden="true">{statusSort === 'ACTIVE_FIRST' ? '▲' : statusSort === 'INACTIVE_FIRST' ? '▼' : '↕'}</span>
                                </button>
                            </th>
                            <th scope="col">관리</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            <tr><td colSpan="4" className="semester-table-empty">학기 정보를 불러오는 중입니다.</td></tr>
                        ) : semesters.length === 0 ? (
                            <tr><td colSpan="4" className="semester-table-empty">등록된 학기가 없습니다.</td></tr>
                        ) : sortedSemesters.map((semester) => (
                            <tr key={semester.id}>
                                <td>{semester.year}년</td>
                                <td>{SEMESTER_LABELS[semester.semester_] || semester.semester_}</td>
                                <td>
                                    <select
                                        className={`semester-status-select ${semester.semester_status === 'ACTIVE' ? 'is-active' : ''}`}
                                        aria-label={`${semester.year}년 ${SEMESTER_LABELS[semester.semester_]} 상태`}
                                        value={semester.semester_status}
                                        disabled={savingId !== null || deletingId !== null}
                                        onChange={(event) => updateStatus(semester, event.target.value)}
                                    >
                                        <option value="ACTIVE">활성</option>
                                        <option value="INACTIVE">비활성</option>
                                    </select>
                                </td>
                                <td>
                                    <button
                                        className="semester-delete-button"
                                        type="button"
                                        disabled={savingId !== null || deletingId !== null}
                                        onClick={() => deleteSemester(semester)}
                                    >
                                        {deletingId === semester.id ? '삭제 중…' : '삭제'}
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {addOpen && (
                <div className="semester-dialog-backdrop" onMouseDown={(event) => {
                    if (event.target === event.currentTarget && !addBusy) setAddOpen(false);
                }}>
                    <section
                        className="semester-dialog"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="semester-dialog-title"
                    >
                        <h2 id="semester-dialog-title">학기 추가</h2>
                        <form onSubmit={addSemester}>
                            <label className="semester-form-field">
                                년도
                                <input
                                    type="number"
                                    min="1"
                                    step="1"
                                    required
                                    value={newSemester.year}
                                    disabled={addBusy}
                                    onChange={(event) => setNewSemester((previous) => ({ ...previous, year: event.target.value }))}
                                />
                            </label>
                            <label className="semester-form-field">
                                학기
                                <select
                                    value={newSemester.semester_}
                                    disabled={addBusy}
                                    onChange={(event) => setNewSemester((previous) => ({ ...previous, semester_: event.target.value }))}
                                >
                                    {Object.entries(SEMESTER_LABELS).map(([key, label]) => (
                                        <option key={key} value={key}>{label}</option>
                                    ))}
                                </select>
                            </label>
                            {addError && <p className="semester-feedback semester-feedback-error" role="alert">{addError}</p>}
                            <div className="semester-dialog-actions">
                                <button type="button" className="semester-cancel-button" disabled={addBusy} onClick={() => setAddOpen(false)}>
                                    취소
                                </button>
                                <button type="submit" className="semester-add-button" disabled={addBusy}>
                                    {addBusy ? '추가 중…' : '추가'}
                                </button>
                            </div>
                        </form>
                    </section>
                </div>
            )}
        </section>
    );
}
