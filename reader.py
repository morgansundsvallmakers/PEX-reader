import sqlite3, json, zipfile, shutil
from pathlib import Path
from openpyxl import Workbook
from openpyxl.utils import get_column_letter
from openpyxl.styles import Font
from openpyxl.cell import WriteOnlyCell

HEADERS = [
        "RISName",
        "Undersökning",
        "Protokoll / projektion",
        "Ordning",
        "Acquisition system",
        "Stativ",
        "Kroppsdel",
        "Teknik",
        "AEC standard",
        "Dos (µGy)",
        "kV",
        "mA",
        "Tid (s)",
        "mAs",
        "Fokus",
        "Filter",
        "Sensitivitet",
        "Target EXI",
        "Gradation",
        "Contrast",
        "Spatial frequency",
        "Edge gain",
        "Harmonis gain",
        "Noise reduction",
        "Amplification",
        "OGP-ID",
    ]
def scaled(value, divisor):
    if value is None:
        return None
    result = value / divisor
    if isinstance(result, float) and result.is_integer():
        return int(result)
    return result


def exposure_values(technique, raw_mas, raw_ms):
    """Translate PEX radiography lookup values to readable exposure values.

    2 pt stores a direct mAs selection in OGP_mAs (hundredths of mAs).
    3 pt stores mA in OGP_mAs (hundredths of mA) and exposure time in
    OGP_ms (tenths of a millisecond). mAs is then calculated from mA * s.
    1 pt is the normal AEC mode and normally has no fixed manual values.
    """
    technique = (technique or "").strip()
    ma = None
    time_s = None
    mas = None

    if technique == "2 pt":
        mas = scaled(raw_mas, 100)
    elif technique.startswith("3 pt"):
        ma = scaled(raw_mas, 100)
        time_s = scaled(raw_ms, 10_000)
        if ma is not None and time_s is not None:
            mas = ma * time_s
            if isinstance(mas, float):
                mas = round(mas, 4)
    elif raw_mas is not None and raw_ms is None:
        mas = scaled(raw_mas, 100)

    return ma, time_s, mas



QUERY = """
        SELECT
            r.Name AS ris_name,
            e.Name AS exam_name,
            o.Name AS protocol_name,
            eo.orderOGP AS protocol_order,
            acq.Name AS acquisition_system,
            sp.Name AS stand_position,
            bp.Name AS body_part,
            tech.Value AS technique,
            dose.Dose AS dose,
            kv.Value AS kv_raw,
            mas.Value AS mas_raw,
            ms.Value AS ms_raw,
            f.Name AS focus,
            ft.Name AS filter_value,
            dose.Sensitivity AS sensitivity,
            exi.TargetEXI AS target_exi,
            grad.Name AS gradation,
            grad.Contrast AS contrast,
            sf.Name AS spatial_frequency,
            sf.EdgeFilterGain AS edge_gain,
            sf.HarmonisGain AS harmonis_gain,
            sf.NoiseReduction AS noise_reduction,
            ro.ImageAmplification AS amplification,
            o.ID AS ogp_id
        FROM Exam_OGP eo
        JOIN Exam e ON e.ID = eo.id_exam
        JOIN RISName r ON r.ID = e.ID_RISName
        JOIN OGP o ON o.ID = eo.id_ogp
        JOIN RAD_OGP ro ON ro.ID = o.ID
        LEFT JOIN AcquisitionSystem acq ON acq.ID = o.ID_AcqSystem
        LEFT JOIN StandPosition sp ON sp.ID = o.ID_StandPosition
        LEFT JOIN BodyPart bp ON bp.ID = o.ID_BodyPart
        LEFT JOIN Technique tech ON tech.ID = ro.ID_Technique
        LEFT JOIN Dose_RAD dose ON dose.ID = ro.ID_Dose
        LEFT JOIN OGP_kV kv ON kv.ID = o.ID_kV
        LEFT JOIN OGP_mAs mas ON mas.ID = ro.ID_mAs
        LEFT JOIN OGP_ms ms ON ms.ID = ro.ID_ms
        LEFT JOIN Focus f ON f.ID = o.ID_Focus
        LEFT JOIN FilterType ft ON ft.ID = o.ID_FilterType
        LEFT JOIN EXI_Parameter exi ON exi.ID = ro.ID_EXI_Parameter
        LEFT JOIN GradationParameter grad ON grad.IDs = ro.ID_ImageGradation
        LEFT JOIN SpatialFrequencyParameter sf ON sf.ID = o.ID_ImaSpatialFreqParam
        WHERE r.Name IS NOT NULL
          AND TRIM(r.Name) <> ''
        ORDER BY r.Name COLLATE NOCASE, e.Name COLLATE NOCASE, eo.orderOGP, o.ID
    """
def read_backup(path, suffix):
    if suffix == ".zip":
        with zipfile.ZipFile(path) as z:
            candidates = [i for i in z.infolist() if not i.is_dir() and Path(i.filename).suffix.lower() in {".sqlite",".sqlite3",".db3"}]
            if len(candidates) != 1:
                raise ValueError("Välj en PEX-fil med exakt en SQLite-databas. Äldre MDB stöds ännu inte i PEX Reader.")
            if candidates[0].file_size > 512*1024*1024:
                raise ValueError("Databasen är större än 512 MiB.")
            with z.open(candidates[0]) as source, open("/tmp/reader.sqlite","wb") as target:
                shutil.copyfileobj(source,target)
        path = "/tmp/reader.sqlite"
    with sqlite3.connect(f"file:{path}?mode=ro", uri=True) as conn:
        rows = []
        for r in conn.execute(QUERY):
            ris,exam,protocol,order,acq,stand,body,tech,dose,kv,rawmas,rawms,focus,filt,sens,exi,grad,contrast,sf,edge,harm,noise,amp,oid = r
            if not (protocol or "").replace("-","").strip():
                continue
            ma,seconds,mas = exposure_values(tech,rawmas,rawms)
            rows.append([ris,exam,protocol,order,acq,stand,body,tech,("Ja" if tech=="1 pt" or "aec" in tech.lower() else "Nej") if tech else None,dose,scaled(kv,10),ma,seconds,mas,focus,filt,sens,exi,grad,contrast,sf,edge,harm,("På" if noise else "Av") if noise is not None else None,amp,oid])
    return json.dumps({"headers":HEADERS,"rows":rows},ensure_ascii=False)

def export_selection(payload):
    data=json.loads(payload)
    wb=Workbook()
    ws=wb.active
    ws.title="Undersökningar"
    for row in [data["headers"], *data["rows"]]:
        ws.append(row)
        for cell in ws[ws.max_row]:
            if isinstance(cell.value,str):
                cell.data_type="s"
    ws.freeze_panes="D2"
    ws.auto_filter.ref=ws.dimensions
    for cell in ws[1]:
        cell.font=Font(bold=True)
    for i,header in enumerate(data["headers"],1):
        ws.column_dimensions[get_column_letter(i)].width=min(45,max(12,len(header)+3, max((len(str(r[i-1] or "")) for r in data["rows"]),default=0)+2))
    wb.save("/tmp/reader.xlsx")
