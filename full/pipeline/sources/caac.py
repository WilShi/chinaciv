"""CAAC official 2024 civil-airport throughput workbook, parsed without extras."""

import re
import xml.etree.ElementTree as ET
import zipfile

from ..core.source import Source, SourceInfo
from ._cache import verify

URL = "https://www.caac.gov.cn/XXGK/XXGK/TJSJ/202503/P020250314353470214193.xlsx"
FILENAME = "caac_2024_airport_throughput.xlsx"
NS = {"x": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


def cell_column(ref):
    match = re.match(r"([A-Z]+)", ref)
    value = 0
    for char in match.group(1):
        value = value * 26 + ord(char) - 64
    return value - 1


def integer(value):
    return None if value is None or value == "" else int(value)


def workbook_rows(path):
    """Return cell-value rows from the workbook's first and only sheet."""
    with zipfile.ZipFile(path) as archive:
        shared = ["".join(node.itertext()) for node in ET.fromstring(archive.read("xl/sharedStrings.xml")).findall("x:si", NS)]
        sheet = ET.fromstring(archive.read("xl/worksheets/sheet1.xml"))
        result = []
        for row in sheet.findall(".//x:sheetData/x:row", NS):
            values = []
            for cell in row.findall("x:c", NS):
                column = cell_column(cell.attrib["r"])
                values.extend([None] * (column - len(values) + 1))
                value = cell.find("x:v", NS)
                if value is None:
                    text = None
                elif cell.attrib.get("t") == "s":
                    text = shared[int(value.text)]
                else:
                    text = value.text
                    try:
                        text = float(text)
                    except ValueError:
                        pass
                values[column] = text
            result.append(values)
        return result


class CAAC(Source):
    info = SourceInfo(
        id="caac_2024", title="中国民航局 2024 年民用运输机场吞吐量排名", publisher="中国民用航空局（CAAC）",
        homepage=URL, license="官方公开表格；不假定开放数据许可或批量再发布权",
        description="参考期 2024-01-01 至 2024-12-31。旅客吞吐量是人次（不是登机人数），货邮吞吐量是吨（不是重量不明的货物），起降是架次。保留当前/上年值与官方百分比；名称需经 IATA/ICAO/审核名称交叉表连接 OurAirports。",
        used_for=["机场旅客吞吐量", "货邮吞吐量吨", "起降架次", "官方年度排名"],
    )

    def fetch(self, force=False):
        self.download(URL, FILENAME, force=force, timeout=180, expect_binary=True)
        verify(self.id, FILENAME)

    def process(self):
        self.fetch()
        path, entry = verify(self.id, FILENAME)
        rows = workbook_rows(path)
        title = "".join(str(v) for v in rows[0] if v is not None)
        if title != "2024年全国民用运输机场吞吐量排名":
            raise ValueError(f"unexpected CAAC workbook title: {title}")
        airports = []
        total = None
        notes = []
        for row_number, row in enumerate(rows, 1):
            row = list(row) + [None] * (13 - len(row))
            name = row[0]
            if not isinstance(name, str):
                continue
            if name == "合计":
                total = {"passengers": row[2], "cargo_tonnes": row[6], "movements": row[10]}
                continue
            if not any(isinstance(row[column], (int, float)) for column in (2, 6, 10)):
                if row_number > 5:
                    notes.append(name)
                continue
            airports.append({
                "id": f"caac-row-{row_number}", "name": name, "source_row": row_number,
                "rank_passengers": integer(row[1]), "passengers": integer(row[2]), "passengers_previous": integer(row[3]), "passengers_change_pct": row[4],
                "rank_cargo": integer(row[5]), "cargo_tonnes": row[6], "cargo_previous": row[7], "cargo_change_pct": row[8],
                "rank_movements": integer(row[9]), "movements": integer(row[10]), "movements_previous": integer(row[11]), "movements_change_pct": row[12],
            })
        if len(airports) < 200 or total is None:
            raise ValueError("CAAC workbook coverage/total row was not parsed")
        return {
            "vintage": "CAAC 2024 年参考期", "title": title, "period": ["2024-01-01", "2024-12-31"],
            "airports": airports, "total": total, "notes": notes,
            "units": {"passengers": "passenger journeys (persons), not enplanements", "cargo_tonnes": "metric tonnes of cargo and mail", "movements": "aircraft movements"},
            "source_hash": entry["sha256"], "source_final_url": entry.get("final_url"), "_files": [FILENAME],
        }
