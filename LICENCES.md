# Éléments d'autres auteurs utilisés par l'app

| Élément | Auteur | Licence |
|---|---|---|
| `isnet.onnx`, modèle de détourage ISNet (isnet-general-use) | Xuebin Qin et al., https://github.com/xuebinqin/DIS ; conversion ONNX : https://github.com/danielgatis/rembg (MIT, © 2020 Daniel Gatis) | Apache 2.0, texte dans `LICENCE-APACHE-2.0.txt` |
| `mur.onnx`, modèle qui reconnaît le mur : entraîné pour cette app avec ses propres photos, à partir des poids MobileNetV2 de Keras Applications | Google / équipe Keras, https://github.com/keras-team/keras-applications | poids Apache 2.0 (même texte), code MIT |
| ONNX Runtime Web 1.31.1, chargé depuis jsDelivr ou unpkg | © Microsoft Corporation | MIT |

Modification apportée à `isnet.onnx` : poids compressés en 8 bits (quantification dynamique des convolutions) et sorties secondaires retirées.
