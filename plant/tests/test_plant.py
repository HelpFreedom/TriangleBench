import asyncio
import tempfile
import unittest
from pathlib import Path
from factory.layout import route
from factory.storage import Archive
from factory.engine import Plant

class PublicContracts(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.db=Archive(Path(self.tmp.name)/"work.sqlite")

    def tearDown(self):
        self.db.close()
        self.tmp.cleanup()

    def test_shift(self):
        plant=Plant(self.db)
        async def shift():
            for _ in range(100):
                await plant.tick()
        asyncio.run(shift())
        self.assertEqual(plant.frame()["tick"],100)
        self.assertGreater(plant.s["trips"],0)
        self.assertGreater(len(plant.s["orders"]),1)

    def test_store(self):
        p=Plant(self.db)
        asyncio.run(p.request([dict(op="supply",sku="iron",key="delivery")]))
        self.assertTrue(p.checkpoint())
        self.assertEqual(Plant(self.db,resume=True).s["items"],p.s["items"])

    def test_detour(self):
        self.assertEqual(route("yard","dock",{}),["dock"])
        self.assertEqual(route("yard","dock",{"dock~yard":5}),[])
        self.assertNotIn("west",route("mid","charge",{"mid~west":6}))
