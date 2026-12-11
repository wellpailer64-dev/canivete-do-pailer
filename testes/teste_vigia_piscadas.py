"""Crescimento normal não reinicia a GPU; emergência mantém a proteção. Sem acessar processos do usuário."""
import importlib
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from Functions import vigia_webview as vigia


class VigiaPiscadasTest(unittest.TestCase):
    def setUp(self):
        self.estado = patch.dict(vigia._estado, gpu_alivio=0)
        self.estado.start()
        self.addCleanup(self.estado.stop)

    def test_crescer_com_ram_livre_nao_e_emergencia(self):
        self.assertFalse(vigia._emergencia(5113, 13095))
        self.assertFalse(vigia._emergencia(8000, 4000))

    def test_limite_critico_ou_ram_acabando_continuam_protegidos(self):
        self.assertTrue(vigia._emergencia(vigia.CRITICO_MB, 13000))
        self.assertTrue(vigia._emergencia(4000, vigia.LIVRE_BAIXO_MB - 1))
        self.assertFalse(vigia._emergencia(1000, 500))

    def test_gpu_crescendo_pede_alivio_sem_matar_e_sem_repetir(self):
        gpu = Mock(pid=123)
        aliviar = Mock()
        with patch.object(vigia, '_tipo', return_value='gpu-process'), \
                patch.object(vigia, '_mb', return_value=3000), \
                patch.dict(vigia._fn_aliviar, f=aliviar), \
                patch.object(vigia.threading, 'Thread') as thread:
            vigia._gpu_inchada([gpu], 25)
            self.assertEqual(thread.call_count, 1)
            thread.call_args.kwargs['target']()
            aliviar.assert_called_once()
            vigia._gpu_inchada([gpu], 25)
            self.assertEqual(thread.call_count, 1)
        gpu.kill.assert_not_called()

    def test_sem_callback_na_instancia_antiga_nao_mata_gpu(self):
        gpu = Mock(pid=123)
        with patch.object(vigia, '_tipo', return_value='gpu-process'), \
                patch.object(vigia, '_mb', return_value=3000), patch.dict(vigia._fn_aliviar, f=None):
            vigia._gpu_inchada([gpu], 25)
        gpu.kill.assert_not_called()

    def test_recarga_preserva_thread_e_callbacks(self):
        estado, salvar, aliviar, saude = vigia._estado, vigia._fn_salvar, vigia._fn_aliviar, vigia._SAUDE
        importlib.reload(vigia)
        self.assertIs(vigia._estado, estado)
        self.assertIs(vigia._fn_salvar, salvar)
        self.assertIs(vigia._fn_aliviar, aliviar)
        self.assertIs(vigia._SAUDE, saude)

    def test_laco_antigo_nao_contem_crescimento_normal_apos_recarga(self):
        gpu = Mock(pid=123)
        with patch.object(vigia, '_mb', return_value=5113), \
                patch.object(vigia.psutil, 'virtual_memory', return_value=Mock(available=13095 * 1048576)), \
                patch.object(vigia, '_gpu_inchada') as aliviar, patch.object(vigia, '_pedir_salvar') as salvar:
            vigia._conter([gpu], 'crescendo')
        gpu.kill.assert_not_called()
        salvar.assert_not_called()
        aliviar.assert_called_once()

    def test_contencao_real_ainda_salva_e_interrompe_processo_critico(self):
        gpu = Mock(pid=123)
        with patch.dict(vigia._estado, contencao=0), patch.object(vigia, '_mb', return_value=9500), \
                patch.object(vigia, '_tipo', return_value='gpu-process'), \
                patch.object(vigia.psutil, 'virtual_memory', return_value=Mock(available=4000 * 1048576)), \
                patch.object(vigia, '_pedir_salvar') as salvar:
            vigia._conter([gpu], 'crítico')
        salvar.assert_called_once()
        gpu.kill.assert_called_once()


if __name__ == '__main__':
    unittest.main(verbosity=2)
