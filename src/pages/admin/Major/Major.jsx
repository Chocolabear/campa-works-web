import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import './Major.css';

const sortMajors = (majors, key, direction) => [...majors].sort((a, b) => {
    const result = String(a[key] || '').localeCompare(String(b[key] || ''), 'ko', { numeric: true });
    return direction === 'asc' ? result : -result;
});

export default function Major() {
    const [majors, setMajors] = useState([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [deletingId, setDeletingId] = useState(null);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [formOpen, setFormOpen] = useState(false);
    const [editingMajor, setEditingMajor] = useState(null);
    const [form, setForm] = useState({ major_name: '', major_code: '' });
    const [formError, setFormError] = useState('');
    const [sortConfig, setSortConfig] = useState({ key: 'major_name', direction: 'asc' });

    const loadMajors = useCallback(async () => {
        const { data } = await axios.get('/api/majors');
        setMajors(data);
    }, []);

    useEffect(() => {
        const fetchMajors = async () => {
            try {
                await loadMajors();
            } catch (requestError) {
                setError(requestError.response?.data?.detail || '전공 정보를 불러오지 못했습니다.');
            } finally {
                setLoading(false);
            }
        };
        fetchMajors();
    }, [loadMajors]);

    const openCreateForm = () => {
        setEditingMajor(null);
        setForm({ major_name: '', major_code: '' });
        setFormError('');
        setFormOpen(true);
    };

    const openEditForm = (major) => {
        setEditingMajor(major);
        setForm({ major_name: major.major_name || '', major_code: major.major_code || '' });
        setFormError('');
        setFormOpen(true);
    };

    const submitForm = async (event) => {
        event.preventDefault();
        if (busy) return;

        const majorName = form.major_name.trim();
        const majorCode = form.major_code.trim();
        if (!majorName || !majorCode) {
            setFormError('전공명과 전공코드를 모두 입력해주세요.');
            return;
        }

        setBusy(true);
        setFormError('');

        try {
            const { data: currentMajors } = await axios.get('/api/majors');
            const duplicate = currentMajors.some((major) =>
                major.id !== editingMajor?.id &&
                String(major.major_code).trim().toLowerCase() === majorCode.toLowerCase(),
            );
            if (duplicate) {
                setFormError('이미 등록된 전공코드입니다.');
                return;
            }

            const payload = { major_name: majorName, major_code: majorCode, major_status: "ACTIVE" };
            if (editingMajor) {
                await axios.patch(`/api/majors/${editingMajor.id}`, payload);
            } else {
                await axios.post('/api/majors', payload);
            }

            await loadMajors();
            setFormOpen(false);
            setMessage(editingMajor ? '전공 정보를 수정했습니다.' : '전공을 추가했습니다.');
        } catch (requestError) {
            if (requestError.response?.status === 409) {
                setFormError('이미 등록된 전공코드입니다.');
            } else {
                setFormError(requestError.response?.data?.detail || requestError.response?.data?.message || '전공 정보를 저장하지 못했습니다.');
            }
        } finally {
            setBusy(false);
        }
    };

    const deleteMajor = async (major) => {
        if (busy || deletingId !== null) return;

        setError('');
        setMessage('');
        setDeletingId(major.id);

        try {
            const { data: curriculums } = await axios.get('/api/curriculums');
            const isUsed = curriculums.some((curriculum) => curriculum.major?.id === major.id);
            const label = `${major.major_name} (${major.major_code})`;

            if (!window.confirm(`${label} 전공을 삭제하시겠습니까?`)) return;

            if (isUsed && !window.confirm(`${label} 전공은 커리큘럼에서 사용 중입니다. 관련 데이터에 영향을 줄 수 있습니다. 정말 삭제하시겠습니까?`)) {
                return;
            }

            await axios.delete(`/api/majors/${major.id}`);
            await loadMajors();
            setMessage(`${label} 전공을 삭제했습니다.`);
        } catch (requestError) {
            setError(requestError.response?.data?.detail || requestError.response?.data?.message || '전공 삭제에 실패했습니다.');
        } finally {
            setDeletingId(null);
        }
    };

    const handleSort = (key) => {
        setSortConfig((current) => ({
            key,
            direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc',
        }));
    };

    const sortedMajors = sortMajors(majors, sortConfig.key, sortConfig.direction);
    const sortIndicator = (key) => sortConfig.key === key
        ? (sortConfig.direction === 'asc' ? '▲' : '▼')
        : '↕';

    return (
        <section className="major-page">
            <header className="major-page-header">
                <div>
                    <h1 className="page_title">전공 관리</h1>
                    <p className="page_subtitle">전공명과 전공코드를 등록하고 관리합니다.</p>
                </div>
                <button className="major-primary-button" type="button" onClick={openCreateForm}>
                    + 전공 추가
                </button>
            </header>

            {error && <p className="major-feedback major-feedback-error" role="alert">{error}</p>}
            {message && <p className="major-feedback" role="status">{message}</p>}

            <div className="major-table-wrap">
                <table className="major-table">
                    <thead>
                        <tr>
                            <th scope="col">
                                <button className="major-sort-button" type="button" onClick={() => handleSort('major_name')}>
                                    전공명 <span aria-hidden="true">{sortIndicator('major_name')}</span>
                                </button>
                            </th>
                            <th scope="col">
                                <button className="major-sort-button" type="button" onClick={() => handleSort('major_code')}>
                                    전공코드 <span aria-hidden="true">{sortIndicator('major_code')}</span>
                                </button>
                            </th>
                            <th scope="col">관리</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            <tr><td colSpan="3" className="major-table-empty">전공 정보를 불러오는 중입니다.</td></tr>
                        ) : sortedMajors.length === 0 ? (
                            <tr><td colSpan="3" className="major-table-empty">등록된 전공이 없습니다.</td></tr>
                        ) : sortedMajors.map((major) => (
                            <tr key={major.id}>
                                <td>{major.major_name}</td>
                                <td>{major.major_code}</td>
                                <td className="major-actions-cell">
                                    <button className="major-edit-button" type="button" disabled={deletingId !== null} onClick={() => openEditForm(major)}>
                                        수정
                                    </button>
                                    <button className="major-delete-button" type="button" disabled={busy || deletingId !== null} onClick={() => deleteMajor(major)}>
                                        {deletingId === major.id ? '삭제 중…' : '삭제'}
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {formOpen && (
                <div className="major-dialog-backdrop" onMouseDown={(event) => {
                    if (event.target === event.currentTarget && !busy) setFormOpen(false);
                }}>
                    <section className="major-dialog" role="dialog" aria-modal="true" aria-labelledby="major-dialog-title">
                        <h2 id="major-dialog-title">{editingMajor ? '전공 수정' : '전공 추가'}</h2>
                        <form onSubmit={submitForm}>
                            <label className="major-form-field">
                                전공명
                                <input
                                    type="text"
                                    maxLength="100"
                                    required
                                    value={form.major_name}
                                    disabled={busy}
                                    onChange={(event) => setForm((current) => ({ ...current, major_name: event.target.value }))}
                                />
                            </label>
                            <label className="major-form-field">
                                전공코드
                                <input
                                    type="text"
                                    maxLength="50"
                                    required
                                    value={form.major_code}
                                    disabled={busy}
                                    onChange={(event) => setForm((current) => ({ ...current, major_code: event.target.value }))}
                                />
                            </label>
                            {formError && <p className="major-feedback major-feedback-error" role="alert">{formError}</p>}
                            <div className="major-dialog-actions">
                                <button className="major-cancel-button" type="button" disabled={busy} onClick={() => setFormOpen(false)}>취소</button>
                                <button className="major-primary-button" type="submit" disabled={busy}>{busy ? '저장 중…' : editingMajor ? '수정' : '추가'}</button>
                            </div>
                        </form>
                    </section>
                </div>
            )}
        </section>
    );
}
