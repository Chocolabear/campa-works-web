import { useState, useEffect, useRef } from 'react';
import './Lectureroom.css';
import * as XLSX from 'xlsx';
import axios from 'axios';
import downloadIcon from '../../../assets/icons/down.png';
import searchIcon from '../../../assets/icons/sear.png';

export default function Lectureroom() {
    const [searchTerm, setSearchTerm] = useState('');
    const [roomList, setRoomList] = useState([]);
    const [loading, setLoading] = useState(true);
    const fileInputRef = useRef(null);
    const [panelOpen, setPanelOpen] = useState(false);
    const [form, setForm] = useState({ building: '', room: '', capacity: '' });
    const [sortConfig, setSortConfig] = useState({ key: null, direction: 'asc' });

    const handleSort = (key) => {
        setSortConfig((prev) => ({ key, direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc' }));
    };

    useEffect(() => {
        const fetchRooms = async () => {
            try {
                const response = await axios.get('/api/classrooms');
                setRoomList(response.data);
            } catch (error) {
                console.error('Error fetching lecture rooms:', error);
            } finally {
                setLoading(false);
            }
        };
        fetchRooms();
    }, []);

    const filteredData = roomList.filter(
        (item) =>
          item.building?.toLowerCase().includes(searchTerm.toLowerCase()) || item.room?.includes(searchTerm));

    const compareValues = (a, b) => {
        if (typeof a === 'number' && typeof b === 'number') return a - b;
        if (typeof a === 'boolean') return a === b ? 0 : a ? -1 : 1;
        return String(a).localeCompare(String(b), 'ko', { numeric: true });
    };

    const sortedData = sortConfig.key
        ? [...filteredData].sort((a, b) => {
            const result = compareValues(a[sortConfig.key] ?? '', b[sortConfig.key] ?? '');
            return sortConfig.direction === 'asc' ? result : -result;
        })
        : filteredData;

    const handleDownloadTemplate = () => {
        const templateData = [
            {
                '건물':'예시 건물명',
                '강의실명':'예시 강의실명',
                '수용인원':'예시 수용인원',
                '사용 여부' : '가능 or 불가'
            }
        ];

        const worksheet = XLSX.utils.json_to_sheet(templateData);
        worksheet['!cols'] = [{ wch: 15 }, { wch: 20 }, { wch: 10 }, { wch: 10 }];
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, '강의실등록양식');
        XLSX.writeFile(workbook, '강의실_등록_기본_양식.xlsx');
    };

    const handleSubmit = async (e) => {
    e.preventDefault();
    const capacity = Number(form.capacity);
    if (!form.building.trim() || !form.room.trim()) return alert('건물명과 강의실명을 입력해주세요.');
    if (!Number.isInteger(capacity) || capacity < 0) return alert('수용인원은 0 이상의 정수여야 합니다.');

    try {
        await axios.post('/api/classrooms', {
            building: form.building.trim(),
            room: form.room.trim(),
            capacity,
            is_available: true,
        });
        const refreshed = await axios.get('/api/classrooms');
        setRoomList(refreshed.data);
        setForm({ building: '', room: '', capacity: '' });
        setPanelOpen(false);
    } catch (error) {
        alert(error.response?.status === 409
            ? '이미 등록된 강의실입니다.'
            : '등록 실패\n' + (error.response?.data?.message || error.message));
    }
};
    
    const handleBulkInsertClick = () => {
        if (fileInputRef.current) {
            fileInputRef.current.click();
        }
    };

        const handleFileChange = async (e) => {
        const input = e.target;
        const file = input.files[0];
        if (!file) return;

        input.disabled = true;

        try {
            const workbook = XLSX.read(await file.arrayBuffer(), {
                type: 'array',
            });
            const worksheet = workbook.Sheets[workbook.SheetNames[0]];

            if (!worksheet) {
                throw new Error('엑셀 파일에 시트가 없습니다.');
            }

            const rows = XLSX.utils.sheet_to_json(worksheet, {
                header: 1,
                defval: '',
                blankrows: true,
            });

            const header = (rows[0] || []).map((value) =>
                String(value).trim(),
            );
            const buildingColumn = header.indexOf('건물');
            const roomColumn = header.indexOf('강의실명');
            const capacityColumn = header.indexOf('수용인원');
            const statusColumn = header.indexOf('사용 여부');

            if (
                buildingColumn === -1 ||
                roomColumn === -1 ||
                capacityColumn === -1
            ) {
                throw new Error(
                    '첫 행에 건물, 강의실명, 수용인원 열이 필요합니다.',
                );
            }

            for (const merge of worksheet['!merges'] || []) {
                if (
                    merge.s.c !== buildingColumn ||
                    merge.e.c !== buildingColumn
                ) {
                    continue;
                }

                const building = rows[merge.s.r]?.[buildingColumn] || '';

                for (let rowIndex = merge.s.r + 1; rowIndex <= merge.e.r; rowIndex++) {
                    if (rows[rowIndex]) {
                        rows[rowIndex][buildingColumn] = building;
                    }
                }
            }

            const classrooms = [];
            const errors = [];
            const seen = new Set();

            for (let i = 1; i < rows.length; i++) {
                const row = rows[i];

                if (row.every((value) => String(value).trim() === '')) {
                    continue;
                }

                const building = String(row[buildingColumn] ?? '').trim();
                const room = String(row[roomColumn] ?? '').trim();
                const capacityText = String(row[capacityColumn] ?? '').trim();
                const status = statusColumn === -1
                    ? ''
                    : String(row[statusColumn] ?? '').trim();

                if (
                    building === '예시 건물명' &&
                    room === '예시 강의실명'
                ) {
                    continue;
                }

                if (
                    ['건물', '건물명'].includes(building) &&
                    ['강의실명', '호실'].includes(room)
                ) {
                    continue;
                }

                const rowNumber = i + 1;
                const capacity = Number(capacityText);

                if (!building) {
                    errors.push(rowNumber + '행: 건물명이 없습니다.');
                }

                if (!room) {
                    errors.push(rowNumber + '행: 강의실명이 없습니다.');
                }

                if (
                    capacityText === '' ||
                    !Number.isInteger(capacity) ||
                    capacity < 0 ||
                    capacity > 2147483647
                ) {
                    errors.push(
                        rowNumber + '행: 수용인원은 0 이상의 정수여야 합니다.',
                    );
                }

                const key = JSON.stringify([building, room]);

                if (seen.has(key)) {
                    errors.push(
                        rowNumber + '행: 파일 안에 같은 건물·강의실이 중복됩니다.',
                    );
                }
                seen.add(key);

                classrooms.push({
                    rowNumber,
                    data: {
                        building,
                        room,
                        capacity,
                        is_available: !status.includes('불가'),
                    },
                });
            }

            if (errors.length > 0) {
                throw new Error(errors.join('\n'));
            }

            if (classrooms.length === 0) {
                throw new Error('등록할 강의실이 없습니다.');
            }

            const results = await Promise.allSettled(
                classrooms.map((classroom) =>
                    axios.post('/api/classrooms', classroom.data),
                ),
            );

            let successCount = 0;
            let duplicateCount = 0;
            const failures = [];

            results.forEach((result, index) => {
                if (result.status === 'fulfilled') {
                    successCount += 1;
                    return;
                }

                const error = result.reason;

                if (error.response?.status === 409) {
                    duplicateCount += 1;
                    return;
                }

                failures.push(
                    classrooms[index].rowNumber + '행: ' +
                    (error.response?.data?.message || error.message),
                );
            });

            let refreshError = '';

            try {
                const refreshed = await axios.get('/api/classrooms');
                setRoomList(refreshed.data);
            } catch (error) {
                refreshError =
                    '\n목록 갱신에 실패했습니다. 새로고침해주세요.\n' +
                    (error.response?.data?.message || error.message);
            }

            let message =
                '등록 성공 ' + successCount + '건\n' +
                '이미 등록됨 ' + duplicateCount + '건\n' +
                '등록 실패 ' + failures.length + '건';

            if (failures.length > 0) {
                message += '\n\n' + failures.join('\n');
            }

            alert(message + refreshError);
        } catch (error) {
            console.error('Error processing Excel file:', error);
            alert(
                '엑셀 등록 실패\n' +
                (error.response?.data?.message || error.message),
            );
        } finally {
            input.value = '';
            input.disabled = false;
        }
    };


    if (loading)
      {
          return <div className="Container">로딩 중...</div>;
      } 

    return (
      <div className="Container">
        <input type="file" ref={fileInputRef} style={{ display: 'none' }} onChange={handleFileChange} accept=".xlsx, .xls" />
        <div className="Header">
          <div>
            <h1 className="page_title">강의실 관리</h1>
            <p className="page_subtitle">수업 배정에 필요한 학과 내 시설 리스트입니다.</p>
          </div>

          <div className="button_group">
            <button className="btn" onClick={handleDownloadTemplate}>
              <img src={downloadIcon} alt="다운로드 아이콘" className="btn_icon_img" />
              기본 양식 다운로드
            </button>
            <button className="btn" onClick={handleBulkInsertClick}>
              <span className="btn_icon">+</span>
              강의실 다중 등록
            </button>
            <button className="btn" onClick={() => setPanelOpen(true)}>
              <span className="btn_icon">+</span>
              강의실 등록
            </button>
          </div>
        </div>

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

        <div className="table_container">
          <table className="lectureroom_table">
            <thead>
              <tr>
                <th style={{ width: '60px' }}>#</th>
                <th style={{ cursor: 'pointer' }} onClick={() => handleSort('building')}>
                    건물명 {sortConfig.key === 'building' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '↕'}
                </th>
                <th style={{ cursor: 'pointer' }} onClick={() => handleSort('room')}>
                    강의실 {sortConfig.key === 'room' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '↕'}
                </th>
                <th style={{ cursor: 'pointer' }} onClick={() => handleSort('capacity')}>
                    수용인원 {sortConfig.key === 'capacity' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '↕'}
                </th>
                <th style={{ cursor: 'pointer' }} onClick={() => handleSort('is_available')}>
                    사용 여부 {sortConfig.key === 'is_available' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '↕'}
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredData.length > 0 ? (
                sortedData.map((row, index) => (
                    <tr key={row.id || index}>
                      <td className="col_id">{String(index + 1).padStart(2, '0')}</td>
                      <td>{row.building || '-'}</td>
                      <td className="col_name">{row.room || '-'}</td>
                      <td>{row.capacity ?? 0}명</td>
                      <td>{row.is_available ? '가능' : '불가능'}</td>
                    </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="5" className="no_data">
                    검색 결과가 없습니다.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {panelOpen && <div className="panel_overlay" onClick={() => setPanelOpen(false)} />}
          <aside className={`side_panel ${panelOpen ? 'open' : ''}`}>
            <div className="panel_header">
              <h2>강의실 등록</h2>
              <button type="button" className="panel_close" onClick={() => setPanelOpen(false)} aria-label="닫기">×</button>
            </div>
            <form onSubmit={handleSubmit} className="panel_form">
              <label>건물명
                <input value={form.building} onChange={(e) => setForm({ ...form, building: e.target.value })} />
              </label>
              <label>강의실명
                <input value={form.room} onChange={(e) => setForm({ ...form, room: e.target.value })} />
              </label>
              <label>수용인원
                <input type="number" min="0" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
              </label>
                <button type="submit" className="btn">등록</button>
              </form>
          </aside>
      </div>
    );
  }