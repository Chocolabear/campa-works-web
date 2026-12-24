import { useState, useRef,useEffect } from 'react';
import './Facility.css';
import * as XLSX from 'xlsx';
import axios from 'axios';
import downloadIcon from '../../../assets/icons/down.png';
import searchIcon from '../../../assets/icons/sear.png';


export default function Facility() {
    const [facilityList, setFacilityList] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const fileInputRef = useRef(null);
    const [registerOpen, setRegisterOpen] = useState(false);
    const [registerBusy, setRegisterBusy] = useState(false);
    const [registerError, setRegisterError] = useState('');
    const [facilityForm, setFacilityForm] = useState({
        facility_name: '',
        facility_description: '',
    });

    useEffect(() => {
    const fetchFacilities = async () => {
          try {
              const response = await axios.get('/api/facilities');
              setFacilityList(response.data);
          } catch (error) {
              console.error('Error fetching facilities:', error);
          } finally {
              setLoading(false);
          }
      };
      fetchFacilities();
    }, []);

    const filteredData = facilityList.filter(
    (item) =>
      item.facility_name?.toLowerCase().includes(searchTerm.toLowerCase()) || item.facility_description?.toLowerCase().includes(searchTerm.toLowerCase()));

    const handleDownloadTemplate = () => {
        const templateData = [
            {
                '명칭': '예시 시설명',
                '상세 설명': '예시 상세 설명',
            },
        ];

        const worksheet = XLSX.utils.json_to_sheet(templateData);

        worksheet['!cols'] = [{ wch: 25 },{ wch: 40 }];

        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, '시설등록양식');
        XLSX.writeFile(workbook, '시설_등록_기본_양식.xlsx');
    };

    const handleBulkInserClick = () => {
        if (fileInputRef.current) {
                fileInputRef.current.click();
        }
    };

    const handleFileChange = async(e) => {
        const file = e.target.files[0];
        if(!file) return;

        const reader  = new FileReader();
        reader.onload = async (event) => {
          try{
              const data = new Uint8Array(event.target.result);
              const workbook = XLSX.read(data, { type: 'array' });
              const firstSheetName = workbook.SheetNames[0];
              const worksheet = workbook.Sheets[firstSheetName];
              const rawJsonData = XLSX.utils.sheet_to_json(worksheet);

              const jsonData = rawJsonData.filter((row) => 
                !(
                    row['명칭'] === '예시 시설명' && 
                    row['상세 설명'] === '예시 상세 설명'
                )
              );
              if (jsonData.length === 0) {
                  alert('엑셀 파일이 비어있습니다. 확인 후 다시 시도해주세요.');
                  return;
              }

              const errors = [];
              const isEmpty = (val) => val === undefined || val === null || String(val).trim() === '';
              for (let i = 0; i < jsonData.length; i++) {
                  const row = jsonData[i];
                  const rownum = i + 2;
                  if (isEmpty(row['명칭']))
                        errors.push("엑셀 "+ rownum +"행 명칭");
                  if (isEmpty(row['상세 설명']))
                        errors.push("엑셀 "+ rownum +"행 상세 설명");
                }

                if (errors.length > 0)
                  {
                    alert("다음 항목의 값들이 비어있습니다. 채워주세요.\n- " + errors.join("\n- "));
                    return;
                  }

              const results = await Promise.allSettled(
                  jsonData.map((row) =>
                    axios.post('/api/facilities',
                      {
                        facility_name: String(row['명칭'] || ''),
                        facility_description: String(row['상세 설명'] || ''),
                      })
                  )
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

                  failures.push((index + 2) + '행: ' +(error.response?.data?.message || error.message),);
              });

              let refreshError = '';

              try {
                  const refreshed = await axios.get('/api/facilities');
                  setFacilityList(refreshed.data);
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
                console.error('엑셀 등록 실패:', error);
                alert('엑셀 등록 실패 ' + (error.response?.data?.detail || '통신 오류'));
            } finally {
                e.target.value = '';
            }
        };
        reader.readAsArrayBuffer(file);
    };

    const openFacilityRegister = () => {
        setRegisterError('');
        setRegisterOpen(true);
    };

    const closeFacilityRegister = () => {
        if (registerBusy) return;
        setRegisterOpen(false);
    };

    const changeFacilityForm = (e) => {
        const { name, value } = e.target;

        setFacilityForm((previous) => ({
            ...previous,
            [name]: value,
        }));
    };

    const submitFacilityRegister = async (e) => {
        e.preventDefault();
        if (registerBusy) return;

        const facilityName = facilityForm.facility_name.trim();
        const facilityDescription = facilityForm.facility_description.trim();

        if (!facilityName) {
            setRegisterError('시설 명칭을 입력해주세요.');
            return;
        }

        setRegisterBusy(true);
        setRegisterError('');

        try {
            await axios.post('/api/facilities', {
                facility_name: facilityName,
                facility_description: facilityDescription || null,
            });

            const refreshed = await axios.get('/api/facilities');
            setFacilityList(refreshed.data);
            setFacilityForm({
                facility_name: '',
                facility_description: '',
            });
            setRegisterOpen(false);
        } catch (error) {
            if (error.response?.status === 409) {
                setRegisterError('이미 등록된 시설입니다.');
            } else {
                setRegisterError('등록 실패: ' + (error.response?.data?.message || error.message));
            }
        } finally {
            setRegisterBusy(false);
        }
    };

  if (loading)
      {
        return <div className="Container">로딩 중...</div>;
      }
      
  return (
    <div className="Container">
        <input type="file" ref={fileInputRef} style={{ display: 'none' }} accept=".xlsx, .xls" onChange={handleFileChange} />
        <div className="Header">
            <div>
              <h1 className="page_title">시설 관리</h1>
              <p className="page_subtitle">수업 배정에 필요한 학과 내 시설 리스트입니다.</p>
            </div>

            <div className="button_group">
                <button className="btn" onClick={handleDownloadTemplate}>
                  <img src={downloadIcon} alt="다운로드 아이콘" className="btn_icon_img" />
                  기본 양식 다운로드
                </button>
                <button type="button" className="btn" onClick={handleBulkInserClick}>
                  <span className="btn_icon">+</span>
                  시설 다중 등록
                </button>
                <button type="button" className="btn" onClick={openFacilityRegister}>
                  <span className="btn_icon">+</span>
                  시설 등록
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
              onChange={(e) => setSearchTerm(e.target.value)}/>
          </div>

          <div className="table_container">
            <table className="facility_table">
              <thead>
                <tr>
                  <th style={{ width: '60px' }}>#</th>
                  <th style={{ width: '35%' }}>명칭</th>
                  <th>상세 설명</th>
                </tr>
              </thead>
              <tbody>
                {filteredData.length > 0 ? (
                  filteredData.map((row, index) => (
                    <tr key={row.id || index}>
                      <td className="col_id">{String(index + 1).padStart(2, '0')}</td>
                      <td className="col_name">{row.facility_name}</td>
                      <td className="col_description">{row.facility_description || '-'}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="3" className="no_data">
                      검색 결과가 없습니다.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {registerOpen && (
            <>
              <div className="registration-overlay" onClick={closeFacilityRegister} />

              <aside
                className="registration-panel"
                role="dialog"
                aria-modal="true"
                aria-labelledby="facility-register-title"
              >
                <div className="registration-header">
                  <h2 id="facility-register-title">시설 등록</h2>
                  <button
                    type="button"
                    className="registration-close"
                    onClick={closeFacilityRegister}
                    disabled={registerBusy}
                    aria-label="닫기"
                  >
                    ×
                  </button>
                </div>

                <form className="registration-form" onSubmit={submitFacilityRegister}>
                  <fieldset disabled={registerBusy}>
                    <label>
                      명칭
                      <input
                        name="facility_name"
                        value={facilityForm.facility_name}
                        onChange={changeFacilityForm}
                        placeholder="예: 빔프로젝터"
                        required
                      />
                    </label>

                    <label>
                      상세 설명
                      <textarea
                        name="facility_description"
                        value={facilityForm.facility_description}
                        onChange={changeFacilityForm}
                        placeholder="예: 강의실 전면 설치형"
                        rows={4}
                      />
                    </label>
                  </fieldset>

                  {registerError && <p role="alert">{registerError}</p>}

                  <button type="submit" className="btn" disabled={registerBusy}>
                    {registerBusy ? '처리 중…' : '등록'}
                  </button>
                </form>
              </aside>
            </>
          )}
        </div>
    );
}