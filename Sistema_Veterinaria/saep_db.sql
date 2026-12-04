CREATE DATABASE IF NOT EXISTS saep_veterinaria CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE saep_veterinaria;

SET FOREIGN_KEY_CHECKS=0;
DROP TABLE IF EXISTS agendamentos;
DROP TABLE IF EXISTS pets;
DROP TABLE IF EXISTS tutores;
DROP TABLE IF EXISTS usuarios;
SET FOREIGN_KEY_CHECKS=1;

CREATE TABLE usuarios (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nome VARCHAR(120) NOT NULL,
  email VARCHAR(120) NOT NULL UNIQUE,
  senha_hash VARCHAR(255) NOT NULL,
  ativo TINYINT(1) NOT NULL DEFAULT 1,
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE tutores (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nome VARCHAR(120) NOT NULL,
  cpf_criptografado VARCHAR(255) NOT NULL,
  telefone VARCHAR(20),
  email VARCHAR(120),
  endereco VARCHAR(255),
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE pets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nome VARCHAR(100) NOT NULL,
  especie VARCHAR(50) NOT NULL,
  raca VARCHAR(80),
  data_nascimento DATE,
  sexo VARCHAR(20),
  tutor_id INT NOT NULL,
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_pets_tutores FOREIGN KEY (tutor_id) REFERENCES tutores(id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE agendamentos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  pet_id INT NOT NULL,
  data_agendamento DATE NOT NULL,
  horario TIME NOT NULL,
  motivo VARCHAR(255),
  status ENUM('Agendado','Realizado','Cancelado') NOT NULL DEFAULT 'Agendado',
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_agendamentos_pets FOREIGN KEY (pet_id) REFERENCES pets(id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- Usuário demonstrativo: admin@vetcare.com / Admin@123
INSERT INTO usuarios (nome,email,senha_hash,ativo) VALUES
('Administrador','admin@vetcare.com','$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9ll',1),
('Recepção','recepcao@vetcare.com','$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9ll',1),
('Gerente','gerente@vetcare.com','$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9ll',1);

-- CPFs abaixo estão criptografados com AES-256-GCM.
-- A chave correspondente está no .env.example; troque-a em produção e recripte os registros.
INSERT INTO tutores (nome,cpf_criptografado,telefone,email,endereco) VALUES
('Mariana Oliveira','UkndSKbYP8RjmUgY.Js9BOGo1sYUd7sPIgZTAfg==.fj66SQwN2941Svs=','12999990001','mariana@email.com','Rua das Flores, 120'),
('Carlos Santos','NbQPT9KKHTCpRq43.8dkE5jyoBvx5poqx+FDaxg==.Q0fWZrGPwM6we1Y=','12999990002','carlos@email.com','Av. Brasil, 45'),
('Fernanda Lima','kMY2qdr3bYWfnsuq.de3S1/3Wa5JvMjfAHzYjsw==.Glpc3ITGBRZH5ec=','12999990003','fernanda@email.com','Rua Central, 88');

INSERT INTO pets (nome,especie,raca,data_nascimento,sexo,tutor_id) VALUES
('Mel','Cachorro','Golden Retriever','2021-03-12','Fêmea',1),
('Tom','Gato','SRD','2022-07-05','Macho',2),
('Luna','Cachorro','Shih-tzu','2020-11-20','Fêmea',3);

INSERT INTO agendamentos (pet_id,data_agendamento,horario,motivo,status) VALUES
(1,'2026-12-02','09:00:00','Consulta de rotina','Agendado'),
(2,'2026-12-02','10:30:00','Vacinação','Agendado'),
(3,'2026-12-03','14:00:00','Retorno','Agendado');
